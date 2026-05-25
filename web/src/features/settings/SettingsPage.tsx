import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { PageHeader, Empty } from '../../ui/Page';

interface FY { fy_label: string; is_closed: boolean; closed_at: string | null }
interface UserRow { id: string; email: string; role: 'admin'|'operator'; active: boolean; totp_enabled_at: string | null }

export function SettingsPage() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const fy = useQuery({ queryKey: ['fy'], queryFn: () => api<{ items: FY[] }>('/fy') });
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<{ items: UserRow[] }>('/users'), enabled: isAdmin });

  const close = useMutation({
    mutationFn: (label: string) => api(`/fy/${label}/close`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['fy'] }),
  });
  const reopen = useMutation({
    mutationFn: (label: string) => api(`/fy/${label}/reopen`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['fy'] }),
  });
  const reset2fa = useMutation({
    mutationFn: (id: string) => api(`/users/${id}/reset-2fa`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });
  const setActive = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api(`/users/${id}`, { method: 'PATCH', body: { active } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });

  const [showNewUser, setShowNewUser] = useState(false);

  return (
    <div>
      <PageHeader title="Settings" />

      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500 mb-2">Financial Years</h2>
      {fy.data?.items.length === 0 ? (
        <Empty>No FY records yet — they appear as you post entries.</Empty>
      ) : (
        <div className="card mb-6 overflow-x-auto">
          <table className="table">
            <thead><tr><th>FY</th><th>Status</th><th>Closed at</th>{isAdmin && <th></th>}</tr></thead>
            <tbody>
              {(fy.data?.items ?? []).map((f) => (
                <tr key={f.fy_label}>
                  <td className="font-medium">{f.fy_label}</td>
                  <td>
                    <span className={`badge ${f.is_closed ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'}`}>
                      {f.is_closed ? 'closed' : 'open'}
                    </span>
                  </td>
                  <td className="text-slate-500">{f.closed_at ?? '—'}</td>
                  {isAdmin && (
                    <td className="text-right">
                      {f.is_closed
                        ? <button className="btn-secondary" onClick={() => reopen.mutate(f.fy_label)}>Reopen</button>
                        : <button className="btn-danger" onClick={() => close.mutate(f.fy_label)}>Close FY</button>}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {isAdmin && (
        <>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Users</h2>
            <button className="btn-primary" onClick={() => setShowNewUser(true)}>+ New user</button>
          </div>
          {showNewUser && <NewUserForm onClose={() => { setShowNewUser(false); qc.invalidateQueries({ queryKey: ['users'] }); }} />}
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>Email</th><th>Role</th><th>2FA</th><th>Active</th><th></th></tr></thead>
              <tbody>
                {(users.data?.items ?? []).map((u) => (
                  <tr key={u.id}>
                    <td className="font-medium">{u.email}</td>
                    <td><span className="badge bg-slate-100 text-slate-700 capitalize">{u.role}</span></td>
                    <td>{u.totp_enabled_at ? <span className="text-emerald-700 text-xs">enrolled</span> : <span className="text-slate-400 text-xs">not enrolled</span>}</td>
                    <td>{u.active ? 'Yes' : 'No'}</td>
                    <td className="text-right whitespace-nowrap">
                      <button className="btn-secondary mr-2" onClick={() => reset2fa.mutate(u.id)}>Reset 2FA</button>
                      <button className="btn-secondary" onClick={() => setActive.mutate({ id: u.id, active: !u.active })}>{u.active ? 'Deactivate' : 'Activate'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function NewUserForm({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin'|'operator'>('operator');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api('/users', { method: 'POST', body: { email, password, role } }); onClose(); }
    catch (e) { setErr((e as { message?: string }).message ?? 'Failed'); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="card p-4 mb-4 grid grid-cols-1 md:grid-cols-4 gap-3">
      <div><label className="label">Email</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
      <div><label className="label">Initial password (min 8)</label><input className="input" type="text" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} /></div>
      <div>
        <label className="label">Role</label>
        <select className="input" value={role} onChange={(e) => setRole(e.target.value as 'admin'|'operator')}>
          <option value="operator">operator</option>
          <option value="admin">admin</option>
        </select>
      </div>
      {err && <div className="md:col-span-4 text-sm text-red-600">{err}</div>}
      <div className="md:col-span-4 flex gap-2">
        <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create'}</button>
        <button className="btn-secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
