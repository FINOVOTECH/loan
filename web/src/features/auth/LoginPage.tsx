import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setPreToken } from '../../lib/api';

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ stage: string; mustEnroll: boolean; token: string }>(
        '/auth/login', { method: 'POST', body: { email, password } },
      );
      setPreToken(r.token);
      nav(r.mustEnroll ? '/setup-2fa' : '/login/2fa');
    } catch (e) {
      const err = e as { message?: string };
      setError(err?.message ?? 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
      <form onSubmit={onSubmit} className="card p-6 w-full max-w-sm">
        <h1 className="text-lg font-semibold text-slate-800 mb-1">Loan Ledger</h1>
        <p className="text-sm text-slate-500 mb-4">Sign in to continue</p>
        <div className="mb-3">
          <label className="label">Email</label>
          <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </div>
        <div className="mb-4">
          <label className="label">Password</label>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <div className="text-sm text-red-600 mb-3">{error}</div>}
        <button className="btn-primary w-full" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Continue'}</button>
      </form>
    </div>
  );
}
