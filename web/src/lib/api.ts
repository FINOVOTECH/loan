const TOKEN_KEY = 'loan.token';
const PRE_TOKEN_KEY = 'loan.pre_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(t: string | null) {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}
export function getPreToken(): string | null {
  return localStorage.getItem(PRE_TOKEN_KEY);
}
export function setPreToken(t: string | null) {
  if (t) localStorage.setItem(PRE_TOKEN_KEY, t);
  else localStorage.removeItem(PRE_TOKEN_KEY);
}

export interface ApiError {
  status: number;
  code: string;
  message: string;
  body?: unknown;
}

// In dev, VITE_API_URL is unset → we call the relative `/api` path and Vite's
// proxy forwards it to the local API (stripping `/api`). In production, set
// VITE_API_URL to the deployed API origin (e.g. https://loan-api.onrender.com)
// and we call it directly. CORS on the API must allow the frontend origin.
// Render's blueprint injects a bare host (no scheme), so prepend https:// when
// the value isn't already a URL or relative path.
function resolveApiBase(): string {
  const raw = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
  if (!raw) return '/api';
  const noTrail = raw.replace(/\/$/, '');
  if (/^https?:\/\//.test(noTrail) || noTrail.startsWith('/')) return noTrail;
  return `https://${noTrail}`;
}
const API_BASE = resolveApiBase();

export async function api<T = unknown>(
  path: string,
  opts: { method?: string; body?: unknown; usePreToken?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = opts.usePreToken ? getPreToken() : getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  const body = text ? safeJson(text) : null;
  if (!res.ok) {
    const err: ApiError = {
      status: res.status,
      code: (body as { error?: string })?.error ?? 'http_error',
      message: (body as { message?: string })?.message ?? res.statusText,
      body,
    };
    throw err;
  }
  return body as T;
}

function safeJson(s: string): unknown {
  try { return JSON.parse(s); } catch { return s; }
}

export function inr(amount: string | number | null | undefined): string {
  if (amount === null || amount === undefined || amount === '') return '—';
  const n = typeof amount === 'string' ? Number(amount) : amount;
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n);
}
