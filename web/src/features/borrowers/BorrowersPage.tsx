import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useShortcut } from '../../lib/shortcuts';
import { PageHeader, Empty } from '../../ui/Page';

interface Referrer { id: string; name: string; default_commission_pct: string }
interface Borrower {
  id: string;
  name: string;
  phone: string | null;
  alt_phone: string | null;
  pan: string | null;
  address: string | null;
  active: boolean;
  referrer_id: string | null;
  referrer_name: string | null;
}

const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export function BorrowersPage() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['borrowers'], queryFn: () => api<{ items: Borrower[] }>('/borrowers') });
  const [editing, setEditing] = useState<Borrower | null>(null);
  const [showNew, setShowNew] = useState(false);

  const del = useMutation({
    mutationFn: (id: string) => api(`/borrowers/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['borrowers'] }),
  });

  useShortcut({ key: 'n', description: 'New borrower', group: 'Actions', handler: () => { if (isAdmin) setShowNew(true); } }, [isAdmin]);
  useShortcut({ key: 'Escape', description: 'Close form', group: 'Form', handler: () => { setShowNew(false); setEditing(null); } }, []);

  return (
    <div>
      <PageHeader
        title="Borrowers"
        actions={isAdmin ? <button className="btn-primary" onClick={() => setShowNew(true)}>+ New borrower</button> : null}
      />
      <p className="text-sm text-slate-500 mb-4">
        Create a person here first. New loans pick a borrower from this master. The Referrer (Referral by) you set here will auto-fill on every new loan for this person.
      </p>
      {showNew && <BorrowerForm onClose={() => { setShowNew(false); qc.invalidateQueries({ queryKey: ['borrowers'] }); }} />}
      {editing && <BorrowerForm initial={editing} onClose={() => { setEditing(null); qc.invalidateQueries({ queryKey: ['borrowers'] }); }} />}

      {list.data?.items.length === 0 ? (
        <Empty>No borrowers yet.</Empty>
      ) : (
        <>
          <div className="card hidden md:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th><th>PAN</th><th>Phone</th><th>Alt phone</th>
                  <th>Address</th><th>Referral by</th>{isAdmin && <th></th>}
                </tr>
              </thead>
              <tbody>
                {(list.data?.items ?? []).map((b) => (
                  <tr key={b.id}>
                    <td className="font-medium">{b.name}</td>
                    <td className="tabular-nums">{b.pan ?? '—'}</td>
                    <td>{b.phone ?? '—'}</td>
                    <td>{b.alt_phone ?? '—'}</td>
                    <td>{b.address ?? '—'}</td>
                    <td>{b.referrer_name ?? '—'}</td>
                    {isAdmin && (
                      <td className="text-right whitespace-nowrap">
                        <button className="btn-secondary mr-2" onClick={() => setEditing(b)}>Edit</button>
                        <button className="btn-danger" onClick={() => del.mutate(b.id)}>Deactivate</button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden space-y-2">
            {(list.data?.items ?? []).map((b) => (
              <div key={b.id} className="card p-3">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-medium">{b.name}</div>
                    <div className="text-xs text-slate-500">{b.pan ?? '—'}</div>
                  </div>
                  {b.referrer_name && <span className="badge bg-indigo-100 text-indigo-700">Ref: {b.referrer_name}</span>}
                </div>
                <div className="text-sm text-slate-600 mt-1">{b.phone ?? '—'}{b.alt_phone && ` · ${b.alt_phone}`}</div>
                {b.address && <div className="text-sm text-slate-600">{b.address}</div>}
                {isAdmin && (
                  <div className="mt-2 flex gap-2">
                    <button className="btn-secondary" onClick={() => setEditing(b)}>Edit</button>
                    <button className="btn-danger" onClick={() => del.mutate(b.id)}>Deactivate</button>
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

function BorrowerForm({ initial, onClose }: { initial?: Borrower; onClose: () => void }) {
  const refList = useQuery({ queryKey: ['referrers'], queryFn: () => api<{ items: Referrer[] }>('/referrers') });
  const [name, setName] = useState(initial?.name ?? '');
  const [pan, setPan] = useState(initial?.pan ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [altPhone, setAltPhone] = useState(initial?.alt_phone ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [referrerId, setReferrerId] = useState(initial?.referrer_id ?? '');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const panUpper = pan.toUpperCase();
  const panValid = !panUpper || PAN_RE.test(panUpper);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!panValid) { setErr('PAN must be 5 letters + 4 digits + 1 letter (e.g. ABCDE1234F)'); return; }
    setBusy(true); setErr(null);
    try {
      const body = {
        name,
        phone: phone || null,
        alt_phone: altPhone || null,
        pan: panUpper || null,
        address: address || null,
        referrer_id: referrerId || null,
      };
      if (initial) await api(`/borrowers/${initial.id}`, { method: 'PATCH', body });
      else await api('/borrowers', { method: 'POST', body });
      onClose();
    } catch (e) { setErr((e as { message?: string }).message ?? 'Failed'); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="card p-4 mb-4 grid grid-cols-1 md:grid-cols-6 gap-3">
      <div className="md:col-span-3">
        <label className="label">Name *</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="md:col-span-2">
        <label className="label">PAN</label>
        <input
          className={`input uppercase tracking-wider ${!panValid ? 'border-red-400 focus:border-red-500 focus:ring-red-500' : ''}`}
          value={pan}
          onChange={(e) => setPan(e.target.value.toUpperCase().slice(0, 10))}
          placeholder="ABCDE1234F"
          maxLength={10}
        />
      </div>
      <div>
        <label className="label">Mobile</label>
        <input className="input" value={phone ?? ''} onChange={(e) => setPhone(e.target.value)} placeholder="+91-…" />
      </div>
      <div className="md:col-span-2">
        <label className="label">Alternative mobile</label>
        <input className="input" value={altPhone ?? ''} onChange={(e) => setAltPhone(e.target.value)} placeholder="+91-…" />
      </div>
      <div className="md:col-span-4">
        <label className="label">Address</label>
        <input className="input" value={address ?? ''} onChange={(e) => setAddress(e.target.value)} />
      </div>
      <div className="md:col-span-6">
        <label className="label">Referral by (commission will be passed to this referrer)</label>
        <select className="input" value={referrerId ?? ''} onChange={(e) => setReferrerId(e.target.value)}>
          <option value="">— None —</option>
          {refList.data?.items.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name} (default {r.default_commission_pct}%)
            </option>
          ))}
        </select>
        <p className="text-xs text-slate-500 mt-1">
          If set, every new loan for this borrower will pre-fill with this referrer. You can still override per loan.
        </p>
      </div>
      {err && <div className="md:col-span-6 text-sm text-red-600">{err}</div>}
      <div className="md:col-span-6 flex gap-2">
        <button className="btn-primary" type="submit" disabled={busy || !panValid}>
          {busy ? 'Saving…' : (initial ? 'Save changes' : 'Create borrower')}
        </button>
        <button className="btn-secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
