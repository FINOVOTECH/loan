import { Router } from 'express';
import { z } from 'zod';
import argon2 from 'argon2';
import { pool } from '../db/pool.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';

export const usersRouter = Router();
usersRouter.use(requireAuth, requireAdmin);

usersRouter.get('/', async (_req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, email, role, active, totp_enabled_at, created_at FROM users ORDER BY created_at`,
    );
    res.json({ items: rows });
  } catch (e) { next(e); }
});

const body = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['admin', 'operator']),
});

usersRouter.post('/', async (req, res, next) => {
  try {
    const b = body.parse(req.body);
    const hash = await argon2.hash(b.password);
    const { rows } = await pool.query(
      `INSERT INTO users (email, password_hash, role, must_change_password)
       VALUES ($1, $2, $3, true)
       RETURNING id, email, role, active, totp_enabled_at, created_at`,
      [b.email, hash, b.role],
    );
    await audit(null, req.user!.userId, 'create', 'users', rows[0].id, null, rows[0]);
    res.status(201).json(rows[0]);
  } catch (e) { next(e); }
});

usersRouter.post('/:id/reset-2fa', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE users SET totp_secret_encrypted = NULL, totp_enabled_at = NULL WHERE id = $1
       RETURNING id, email, role, totp_enabled_at`,
      [req.params.id],
    );
    if (!rows[0]) throw new HttpError(404, 'not_found');
    await audit(null, req.user!.userId, 'reset_2fa', 'users', req.params.id, null, null);
    res.json(rows[0]);
  } catch (e) { next(e); }
});

usersRouter.patch('/:id', async (req, res, next) => {
  try {
    const patch = z.object({ active: z.boolean().optional(), role: z.enum(['admin','operator']).optional() }).parse(req.body);
    const { rows } = await pool.query(
      `UPDATE users SET
         active = COALESCE($1, active),
         role   = COALESCE($2, role)
       WHERE id = $3
       RETURNING id, email, role, active, totp_enabled_at`,
      [patch.active ?? null, patch.role ?? null, req.params.id],
    );
    if (!rows[0]) throw new HttpError(404, 'not_found');
    await audit(null, req.user!.userId, 'update', 'users', req.params.id, null, rows[0]);
    res.json(rows[0]);
  } catch (e) { next(e); }
});
