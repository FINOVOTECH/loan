import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setPreToken, setToken } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export function TwoFactorVerifyPage() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nav = useNavigate();
  const { refresh } = useAuth();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ token: string }>('/auth/2fa/verify', {
        method: 'POST', body: { code }, usePreToken: true,
      });
      setToken(r.token);
      setPreToken(null);
      await refresh();
      nav('/dashboard');
    } catch (e) {
      setError((e as { message?: string })?.message ?? 'Invalid code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
      <form onSubmit={submit} className="card p-6 w-full max-w-sm">
        <h1 className="text-lg font-semibold text-slate-800 mb-1">Two-factor code</h1>
        <p className="text-sm text-slate-500 mb-4">Open your authenticator app and enter the 6-digit code.</p>
        <input
          className="input tracking-widest text-center text-lg"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoFocus
          required
        />
        {error && <div className="text-sm text-red-600 mt-3">{error}</div>}
        <button className="btn-primary w-full mt-4" type="submit" disabled={busy || code.length !== 6}>
          {busy ? 'Verifying…' : 'Verify'}
        </button>
      </form>
    </div>
  );
}
