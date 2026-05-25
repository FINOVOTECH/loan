import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import rateLimit from 'express-rate-limit';
import { pool } from '../db/pool.js';
import { signSession, requireAuth, requirePre2FA } from '../middleware/auth.js';
import { encrypt, decrypt } from '../services/crypto.js';
import { audit } from '../db/audit.js';
import { HttpError } from '../middleware/errorHandler.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
});

const loginBody = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const { email, password } = loginBody.parse(req.body);
    const { rows } = await pool.query(
      `SELECT id, email, password_hash, role, totp_enabled_at, active, must_change_password
         FROM users WHERE lower(email) = lower($1)`,
      [email],
    );
    const user = rows[0];
    if (!user || !user.active) throw new HttpError(401, 'invalid_credentials');
    const ok = await argon2.verify(user.password_hash, password);
    if (!ok) throw new HttpError(401, 'invalid_credentials');

    const totpEnabled = !!user.totp_enabled_at;
    if (!totpEnabled) {
      // First login flow: issue a pre-2fa token so user can call /2fa/setup then /2fa/verify
      const token = signSession({ userId: user.id, email: user.email, role: user.role }, 'pre-2fa', 10 * 60);
      return res.json({ stage: 'pre-2fa', mustEnroll: true, token });
    }
    const token = signSession({ userId: user.id, email: user.email, role: user.role }, 'pre-2fa', 5 * 60);
    return res.json({ stage: 'pre-2fa', mustEnroll: false, token });
  } catch (e) { next(e); }
});

authRouter.post('/2fa/setup', requirePre2FA, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const { rows } = await pool.query('SELECT email, totp_enabled_at FROM users WHERE id = $1', [userId]);
    const user = rows[0];
    if (!user) throw new HttpError(404, 'not_found');
    if (user.totp_enabled_at) throw new HttpError(400, 'already_enrolled');
    const issuer = process.env.TOTP_ISSUER ?? 'LoanLedger';
    const secret = authenticator.generateSecret();
    const otpauth = authenticator.keyuri(user.email, issuer, secret);
    const qrDataUrl = await QRCode.toDataURL(otpauth);
    // Persist encrypted secret BUT do not mark as enabled until verified
    await pool.query('UPDATE users SET totp_secret_encrypted = $1 WHERE id = $2', [encrypt(secret), userId]);
    res.json({ otpauth, qrDataUrl });
  } catch (e) { next(e); }
});

const verifyBody = z.object({ code: z.string().regex(/^\d{6}$/) });

authRouter.post('/2fa/verify', requirePre2FA, async (req, res, next) => {
  try {
    const { code } = verifyBody.parse(req.body);
    const userId = req.user!.userId;
    const { rows } = await pool.query(
      'SELECT id, email, role, totp_secret_encrypted, totp_enabled_at FROM users WHERE id = $1',
      [userId],
    );
    const user = rows[0];
    if (!user || !user.totp_secret_encrypted) throw new HttpError(400, 'no_secret');
    const secret = decrypt(user.totp_secret_encrypted);
    const ok = authenticator.verify({ token: code, secret });
    if (!ok) throw new HttpError(401, 'invalid_code');
    if (!user.totp_enabled_at) {
      await pool.query('UPDATE users SET totp_enabled_at = now() WHERE id = $1', [userId]);
      await audit(null, userId, 'enroll_2fa', 'users', userId, null, { totp_enabled_at: 'now' });
    }
    const token = signSession({ userId: user.id, email: user.email, role: user.role }, 'session', 12 * 60 * 60);
    res.json({ stage: 'session', token, user: { id: user.id, email: user.email, role: user.role } });
  } catch (e) { next(e); }
});

authRouter.post('/logout', requireAuth, async (_req, res) => {
  // JWT is stateless; client deletes token. Endpoint kept for symmetry.
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, email, role, totp_enabled_at FROM users WHERE id = $1',
    [req.user!.userId],
  );
  res.json({ user: rows[0] ?? null });
});

const changePwBody = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(8) });
authRouter.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = changePwBody.parse(req.body);
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user!.userId]);
    if (!rows[0]) throw new HttpError(404, 'not_found');
    const ok = await argon2.verify(rows[0].password_hash, currentPassword);
    if (!ok) throw new HttpError(401, 'invalid_current');
    const hash = await argon2.hash(newPassword);
    await pool.query(
      'UPDATE users SET password_hash = $1, must_change_password = false WHERE id = $2',
      [hash, req.user!.userId],
    );
    await audit(null, req.user!.userId, 'change_password', 'users', req.user!.userId, null, null);
    res.json({ ok: true });
  } catch (e) { next(e); }
});
