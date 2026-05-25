import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';

export const headsRouter = Router();
headsRouter.use(requireAuth);

headsRouter.get('/', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, type, parent_id, active FROM account_heads WHERE active = true ORDER BY type, name`,
    );
    res.json({ items: rows });
  } catch (e) { next(e); }
});

const body = z.object({
  name: z.string().min(1),
  type: z.enum(['asset', 'liability', 'income', 'expense', 'equity']),
  parent_id: z.string().uuid().optional().nullable(),
});

headsRouter.post('/', requireAdmin, async (req, res, next) => {
  try {
    const b = body.parse(req.body);
    const { rows } = await pool.query(
      `INSERT INTO account_heads (name, type, parent_id) VALUES ($1, $2, $3) RETURNING *`,
      [b.name, b.type, b.parent_id ?? null],
    );
    await audit(null, req.user!.userId, 'create', 'account_heads', rows[0].id, null, rows[0]);
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

headsRouter.patch('/:id', requireAdmin, async (req, res, next) => {
  try {
    const b = body.partial().parse(req.body);
    const { rows: before } = await pool.query('SELECT * FROM account_heads WHERE id = $1', [req.params.id]);
    if (!before[0]) throw new HttpError(404, 'not_found');
    const { rows } = await pool.query(
      `UPDATE account_heads SET
         name = COALESCE($1, name),
         type = COALESCE($2, type),
         parent_id = COALESCE($3, parent_id)
       WHERE id = $4 RETURNING *`,
      [b.name ?? null, b.type ?? null, b.parent_id ?? null, req.params.id],
    );
    await audit(null, req.user!.userId, 'update', 'account_heads', rows[0].id, before[0], rows[0]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});

headsRouter.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    await pool.query('UPDATE account_heads SET active = false WHERE id = $1', [req.params.id]);
    await audit(null, req.user!.userId, 'deactivate', 'account_heads', req.params.id, null, { active: false });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
