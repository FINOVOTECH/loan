import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';

export const referrersRouter = Router();
referrersRouter.use(requireAuth);

referrersRouter.get('/', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, default_commission_pct, active FROM referrers WHERE active = true ORDER BY name`,
    );
    res.json({ items: rows });
  } catch (e) { next(e); }
});

const body = z.object({
  name: z.string().min(1),
  default_commission_pct: z.coerce.number().min(0).max(100),
});

referrersRouter.post('/', requireAdmin, async (req, res, next) => {
  try {
    const b = body.parse(req.body);
    const { rows } = await pool.query(
      `INSERT INTO referrers (name, default_commission_pct) VALUES ($1, $2) RETURNING *`,
      [b.name, b.default_commission_pct],
    );
    await audit(null, req.user!.userId, 'create', 'referrers', rows[0].id, null, rows[0]);
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

referrersRouter.patch('/:id', requireAdmin, async (req, res, next) => {
  try {
    const b = body.partial().parse(req.body);
    const { rows: before } = await pool.query('SELECT * FROM referrers WHERE id = $1', [req.params.id]);
    if (!before[0]) throw new HttpError(404, 'not_found');
    const { rows } = await pool.query(
      `UPDATE referrers SET
         name = COALESCE($1, name),
         default_commission_pct = COALESCE($2, default_commission_pct)
       WHERE id = $3 RETURNING *`,
      [b.name ?? null, b.default_commission_pct ?? null, req.params.id],
    );
    await audit(null, req.user!.userId, 'update', 'referrers', rows[0].id, before[0], rows[0]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});

referrersRouter.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    await pool.query('UPDATE referrers SET active = false WHERE id = $1', [req.params.id]);
    await audit(null, req.user!.userId, 'deactivate', 'referrers', req.params.id, null, { active: false });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
