import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';

export function ChangePasswordPage() {
  const [currentPassword, setCur] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setMsg(null);
    if (newPassword !== confirm) { setErr('Passwords do not match'); return; }
    if (newPassword.length < 8) { setErr('New password must be at least 8 characters'); return; }
    setBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      setMsg('Password changed.');
      setTimeout(() => nav('/dashboard'), 600);
    } catch (e) {
      setErr((e as { message?: string })?.message ?? 'Failed');
    } finally { setBusy(false); }
  }

  return (
    <div className="max-w-md">
      <h1 className="text-xl font-semibold text-slate-800 mb-4">Change password</h1>
      <form onSubmit={submit} className="card p-4 space-y-3">
        <div>
          <label className="label">Current password</label>
          <input className="input" type="password" value={currentPassword} onChange={(e) => setCur(e.target.value)} required />
        </div>
        <div>
          <label className="label">New password (min 8 chars)</label>
          <input className="input" type="password" value={newPassword} onChange={(e) => setNew(e.target.value)} required />
        </div>
        <div>
          <label className="label">Confirm new password</label>
          <input className="input" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
        </div>
        {err && <div className="text-sm text-red-600">{err}</div>}
        {msg && <div className="text-sm text-emerald-600">{msg}</div>}
        <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </div>
  );
}
