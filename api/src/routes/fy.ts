import { Router } from 'express';
import { pool } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';

export const fyRouter = Router();
fyRouter.use(requireAuth);

fyRouter.get('/', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT fy_label, is_closed, closed_at FROM financial_years ORDER BY fy_label DESC`,
    );
    res.json({ items: rows });
  } catch (e) { next(e); }
});

fyRouter.post('/:label/close', requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `INSERT INTO financial_years (fy_label, is_closed, closed_at, closed_by)
       VALUES ($1, true, now(), $2)
       ON CONFLICT (fy_label) DO UPDATE
         SET is_closed = true, closed_at = now(), closed_by = EXCLUDED.closed_by
       RETURNING *`,
      [req.params.label, req.user!.userId],
    );
    await audit(null, req.user!.userId, 'close_fy', 'financial_years', req.params.label, null, rows[0]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});

fyRouter.post('/:label/reopen', requireAdmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE financial_years SET is_closed = false, closed_at = NULL, closed_by = NULL
         WHERE fy_label = $1 RETURNING *`,
      [req.params.label],
    );
    if (!rows[0]) throw new HttpError(404, 'not_found');
    await audit(null, req.user!.userId, 'reopen_fy', 'financial_years', req.params.label, null, rows[0]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});
