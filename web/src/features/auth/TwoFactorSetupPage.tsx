import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, setPreToken, setToken } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export function TwoFactorSetupPage() {
  const [qr, setQr] = useState<string | null>(null);
  const [otpauth, setOtpauth] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nav = useNavigate();
  const { refresh } = useAuth();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api<{ qrDataUrl: string; otpauth: string }>('/auth/2fa/setup', { method: 'POST', usePreToken: true })
      .then((r) => { setQr(r.qrDataUrl); setOtpauth(r.otpauth); })
      .catch((e) => setError((e as { message?: string })?.message ?? 'Setup failed'));
  }, []);

  async function verify(e: React.FormEvent) {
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
      setError((e as { message?: string })?.message ?? 'Verification failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50">
      <form onSubmit={verify} className="card p-6 w-full max-w-md">
        <h1 className="text-lg font-semibold text-slate-800 mb-1">Enable two-factor</h1>
        <p className="text-sm text-slate-500 mb-4">
          Scan this QR with Google Authenticator / Authy, then enter the 6-digit code to finish enrolment.
        </p>
        {qr ? (
          <div className="flex flex-col items-center mb-4">
            <img src={qr} alt="TOTP QR" className="w-48 h-48 border rounded" />
            <details className="mt-2 text-xs text-slate-500">
              <summary>Can't scan? Show secret URI</summary>
              <code className="break-all block mt-1">{otpauth}</code>
            </details>
          </div>
        ) : (
          <div className="text-sm text-slate-500 mb-4">Generating QR…</div>
        )}
        <div className="mb-3">
          <label className="label">6-digit code</label>
          <input
            className="input tracking-widest text-center"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            pattern="\d{6}"
            required
          />
        </div>
        {error && <div className="text-sm text-red-600 mb-3">{error}</div>}
        <button className="btn-primary w-full" type="submit" disabled={busy || code.length !== 6}>
          {busy ? 'Verifying…' : 'Verify & continue'}
        </button>
      </form>
    </div>
  );
}
