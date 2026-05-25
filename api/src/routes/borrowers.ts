import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';

export const borrowersRouter = Router();
borrowersRouter.use(requireAuth);

borrowersRouter.get('/', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT b.id, b.name, b.phone, b.alt_phone, b.pan, b.address, b.active, b.created_at,
              b.referrer_id, r.name AS referrer_name, r.default_commission_pct
         FROM borrowers b
         LEFT JOIN referrers r ON r.id = b.referrer_id
        WHERE b.active = true ORDER BY b.name`,
    );
    res.json({ items: rows });
  } catch (e) { next(e); }
});

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const upsertBody = z.object({
  name: z.string().min(1),
  phone: z.string().optional().nullable(),
  alt_phone: z.string().optional().nullable(),
  pan: z.string().optional().nullable().refine(
    (v) => !v || PAN_RE.test(v.toUpperCase()),
    { message: 'PAN must be 5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)' },
  ),
  address: z.string().optional().nullable(),
  referrer_id: z.string().uuid().optional().nullable(),
});

function normalizePan(v: string | null | undefined): string | null {
  return v ? v.toUpperCase() : null;
}

borrowersRouter.post('/', requireAdmin, async (req, res, next) => {
  try {
    const b = upsertBody.parse(req.body);
    const { rows } = await pool.query(
      `INSERT INTO borrowers (name, phone, alt_phone, pan, address, referrer_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [b.name, b.phone ?? null, b.alt_phone ?? null, normalizePan(b.pan), b.address ?? null, b.referrer_id ?? null, req.user!.userId],
    );
    await audit(null, req.user!.userId, 'create', 'borrowers', rows[0].id, null, rows[0]);
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

borrowersRouter.patch('/:id', requireAdmin, async (req, res, next) => {
  try {
    const b = upsertBody.partial().parse(req.body);
    const { rows: before } = await pool.query('SELECT * FROM borrowers WHERE id = $1', [req.params.id]);
    if (!before[0]) throw new HttpError(404, 'not_found');
    const { rows } = await pool.query(
      `UPDATE borrowers SET
         name        = COALESCE($1, name),
         phone       = COALESCE($2, phone),
         alt_phone   = COALESCE($3, alt_phone),
         pan         = COALESCE($4, pan),
         address     = COALESCE($5, address),
         referrer_id = COALESCE($6, referrer_id)
       WHERE id = $7 RETURNING *`,
      [
        b.name ?? null,
        b.phone ?? null,
        b.alt_phone ?? null,
        b.pan !== undefined ? normalizePan(b.pan) : null,
        b.address ?? null,
        b.referrer_id ?? null,
        req.params.id,
      ],
    );
    await audit(null, req.user!.userId, 'update', 'borrowers', rows[0].id, before[0], rows[0]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});

borrowersRouter.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const { rows: before } = await pool.query('SELECT * FROM borrowers WHERE id = $1', [req.params.id]);
    if (!before[0]) throw new HttpError(404, 'not_found');
    await pool.query('UPDATE borrowers SET active = false WHERE id = $1', [req.params.id]);
    await audit(null, req.user!.userId, 'deactivate', 'borrowers', req.params.id, before[0], { active: false });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
