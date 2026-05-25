import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export type Role = 'admin' | 'operator';
export interface AuthUser {
  userId: string;
  email: string;
  role: Role;
  stage: 'pre-2fa' | 'session';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function getJwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET missing');
  return s;
}

export function signSession(payload: Omit<AuthUser, 'stage'>, stage: AuthUser['stage'], ttlSec: number): string {
  return jwt.sign({ ...payload, stage }, getJwtSecret(), { expiresIn: ttlSec });
}

function readToken(req: Request): string | null {
  const h = req.headers.authorization;
  if (!h) return null;
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthUser;
    if (decoded.stage !== 'session') return res.status(401).json({ error: 'invalid_stage' });
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: 'invalid_token' });
  }
}

export function requirePre2FA(req: Request, res: Response, next: NextFunction) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ error: 'missing_token' });
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthUser;
    if (decoded.stage !== 'pre-2fa') return res.status(401).json({ error: 'invalid_stage' });
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: 'invalid_token' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return res.status(401).json({ error: 'no_user' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'admin_only' });
  next();
}
