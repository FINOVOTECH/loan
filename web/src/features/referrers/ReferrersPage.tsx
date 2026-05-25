import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useShortcut } from '../../lib/shortcuts';
import { PageHeader, Empty } from '../../ui/Page';

interface Referrer { id: string; name: string; default_commission_pct: string; active: boolean }

export function ReferrersPage() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['referrers'], queryFn: () => api<{ items: Referrer[] }>('/referrers') });
  const [editing, setEditing] = useState<Referrer | null>(null);
  const [showNew, setShowNew] = useState(false);
  const del = useMutation({
    mutationFn: (id: string) => api(`/referrers/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['referrers'] }),
  });

  useShortcut({ key: 'n', description: 'New referrer', group: 'Actions', handler: () => { if (isAdmin) setShowNew(true); } }, [isAdmin]);
  useShortcut({ key: 'Escape', description: 'Close form', group: 'Form', handler: () => { setShowNew(false); setEditing(null); } }, []);

  return (
    <div>
      <PageHeader title="Referrers" actions={isAdmin ? <button className="btn-primary" onClick={() => setShowNew(true)}>+ New</button> : null} />
      {showNew && <Form onClose={() => { setShowNew(false); qc.invalidateQueries({ queryKey: ['referrers'] }); }} />}
      {editing && <Form initial={editing} onClose={() => { setEditing(null); qc.invalidateQueries({ queryKey: ['referrers'] }); }} />}
      {list.data?.items.length === 0 ? (
        <Empty>No referrers yet.</Empty>
      ) : (
        <>
          <div className="card hidden md:block">
            <table className="table">
              <thead><tr><th>Name</th><th>Default commission %</th>{isAdmin && <th></th>}</tr></thead>
              <tbody>
                {(list.data?.items ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium">{r.name}</td>
                    <td className="tabular-nums">{r.default_commission_pct}%</td>
                    {isAdmin && (
                      <td className="text-right">
                        <button className="btn-secondary mr-2" onClick={() => setEditing(r)}>Edit</button>
                        <button className="btn-danger" onClick={() => del.mutate(r.id)}>Deactivate</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden space-y-2">
            {(list.data?.items ?? []).map((r) => (
              <div key={r.id} className="card p-3">
                <div className="font-medium">{r.name}</div>
                <div className="text-sm text-slate-600">Default: {r.default_commission_pct}%</div>
                {isAdmin && (
                  <div className="mt-2 flex gap-2">
                    <button className="btn-secondary" onClick={() => setEditing(r)}>Edit</button>
                    <button className="btn-danger" onClick={() => del.mutate(r.id)}>Deactivate</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Form({ initial, onClose }: { initial?: Referrer; onClose: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [pct, setPct] = useState(initial?.default_commission_pct ?? '0');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const body = { name, default_commission_pct: Number(pct) };
      if (initial) await api(`/referrers/${initial.id}`, { method: 'PATCH', body });
      else await api('/referrers', { method: 'POST', body });
      onClose();
    } catch (e) { setErr((e as { message?: string }).message ?? 'Failed'); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="card p-4 mb-4 grid grid-cols-1 md:grid-cols-3 gap-3">
      <div><label className="label">Name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></div>
      <div><label className="label">Default commission %</label><input className="input" type="number" step="0.01" min={0} max={100} value={pct} onChange={(e) => setPct(e.target.value)} required /></div>
      {err && <div className="md:col-span-3 text-sm text-red-600">{err}</div>}
      <div className="md:col-span-3 flex gap-2">
        <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : (initial ? 'Save' : 'Create')}</button>
        <button className="btn-secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
