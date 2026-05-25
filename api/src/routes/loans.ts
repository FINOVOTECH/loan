import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { ensureFyExists, fyLabelFromDate } from '../services/fy.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';

export const loansRouter = Router();
loansRouter.use(requireAuth);

loansRouter.get('/', async (req, res, next) => {
  try {
    const fy = typeof req.query.fy === 'string' ? req.query.fy : null;
    const status = typeof req.query.status === 'string' ? req.query.status : null;
    const params: unknown[] = [];
    const where: string[] = [];
    if (fy) { params.push(fy); where.push(`l.fy_label = $${params.length}`); }
    if (status) { params.push(status); where.push(`l.status = $${params.length}`); }
    const sql = `
      SELECT l.id, l.principal, l.interest_rate_pct, l.commission_pct_snapshot,
             l.disbursed_date, l.fy_label, l.status, l.notes,
             b.id AS borrower_id, b.name AS borrower_name,
             r.id AS referrer_id, r.name AS referrer_name
        FROM loans l
        JOIN borrowers b ON b.id = l.borrower_id
        LEFT JOIN referrers r ON r.id = l.referrer_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY l.disbursed_date DESC, l.created_at DESC`;
    const { rows } = await pool.query(sql, params);
    res.json({ items: rows });
  } catch (e) { next(e); }
});

loansRouter.get('/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT l.*, b.name AS borrower_name, r.name AS referrer_name
         FROM loans l
         JOIN borrowers b ON b.id = l.borrower_id
         LEFT JOIN referrers r ON r.id = l.referrer_id
         WHERE l.id = $1`,
      [req.params.id],
    );
    if (!rows[0]) throw new HttpError(404, 'not_found');
    res.json(rows[0]);
  } catch (e) { next(e); }
});

const createBody = z.object({
  borrower_id: z.string().uuid(),
  referrer_id: z.string().uuid().optional().nullable(),
  principal: z.coerce.number().positive(),
  interest_rate_pct: z.coerce.number().min(0).max(100).default(0),
  commission_pct_snapshot: z.coerce.number().min(0).max(100).optional(),
  disbursed_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  notes: z.string().optional().nullable(),
});

loansRouter.post('/', requireAdmin, async (req, res, next) => {
  try {
    const b = createBody.parse(req.body);
    let commissionPct = b.commission_pct_snapshot ?? 0;
    if (b.referrer_id && b.commission_pct_snapshot === undefined) {
      const { rows: rRows } = await pool.query(
        'SELECT default_commission_pct FROM referrers WHERE id = $1',
        [b.referrer_id],
      );
      if (rRows[0]) commissionPct = Number(rRows[0].default_commission_pct);
    }
    await ensureFyExists(fyLabelFromDate(b.disbursed_date));
    const { rows } = await pool.query(
      `INSERT INTO loans
         (borrower_id, referrer_id, principal, interest_rate_pct,
          commission_pct_snapshot, disbursed_date, notes, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        b.borrower_id, b.referrer_id ?? null, b.principal, b.interest_rate_pct,
        commissionPct, b.disbursed_date, b.notes ?? null, req.user!.userId,
      ],
    );
    await audit(null, req.user!.userId, 'create', 'loans', rows[0].id, null, rows[0]);
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

const patchBody = z.object({
  status: z.enum(['open', 'closed']).optional(),
  notes: z.string().optional().nullable(),
});
loansRouter.patch('/:id', requireAdmin, async (req, res, next) => {
  try {
    const b = patchBody.parse(req.body);
    const { rows: before } = await pool.query('SELECT * FROM loans WHERE id = $1', [req.params.id]);
    if (!before[0]) throw new HttpError(404, 'not_found');
    const { rows } = await pool.query(
      `UPDATE loans SET
         status = COALESCE($1, status),
         notes  = COALESCE($2, notes)
       WHERE id = $3 RETURNING *`,
      [b.status ?? null, b.notes ?? null, req.params.id],
    );
    await audit(null, req.user!.userId, 'update', 'loans', rows[0].id, before[0], rows[0]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});
