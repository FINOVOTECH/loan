import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useShortcut } from '../../lib/shortcuts';
import { PageHeader, Empty } from '../../ui/Page';

type HeadType = 'asset' | 'liability' | 'income' | 'expense' | 'equity';
interface Head {
  id: string;
  name: string;
  type: HeadType;
  parent_id: string | null;
  active: boolean;
}
interface HeadWithChildren extends Head { children: HeadWithChildren[]; depth: number }

const TYPES: HeadType[] = ['asset', 'liability', 'income', 'expense', 'equity'];

function buildTree(items: Head[]): HeadWithChildren[] {
  const byId = new Map<string, HeadWithChildren>(items.map((i) => [i.id, { ...i, children: [], depth: 0 }]));
  const roots: HeadWithChildren[] = [];
  for (const node of byId.values()) {
    if (node.parent_id && byId.has(node.parent_id)) {
      const parent = byId.get(node.parent_id)!;
      parent.children.push(node);
      node.depth = -1; // recompute below
    } else {
      roots.push(node);
    }
  }
  // Walk to compute depth and produce a flat ordered list
  const out: HeadWithChildren[] = [];
  function walk(n: HeadWithChildren, depth: number) {
    n.depth = depth;
    out.push(n);
    n.children.sort((a, b) => a.name.localeCompare(b.name)).forEach((c) => walk(c, depth + 1));
  }
  roots.sort((a, b) => (a.type.localeCompare(b.type) || a.name.localeCompare(b.name))).forEach((r) => walk(r, 0));
  return out;
}

export function HeadsPage() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ['heads'], queryFn: () => api<{ items: Head[] }>('/heads') });
  const [showNew, setShowNew] = useState(false);
  const del = useMutation({
    mutationFn: (id: string) => api(`/heads/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['heads'] }),
  });

  useShortcut({ key: 'n', description: 'New head', group: 'Actions', handler: () => { if (isAdmin) setShowNew(true); } }, [isAdmin]);
  useShortcut({ key: 'Escape', description: 'Close form', group: 'Form', handler: () => setShowNew(false) }, []);

  const tree = useMemo(() => buildTree(list.data?.items ?? []), [list.data]);

  return (
    <div>
      <PageHeader
        title="Account Heads"
        actions={isAdmin ? <button className="btn-primary" onClick={() => setShowNew(true)}>+ New head</button> : null}
      />
      <p className="text-sm text-slate-500 mb-4">
        Heads can be nested. Leave Parent empty to create a top-level group (e.g. "Bank Accounts"). Set a parent to create a sub-account (e.g. "ICICI Current A/c" under "Bank Accounts").
      </p>
      {showNew && <Form items={list.data?.items ?? []} onClose={() => { setShowNew(false); qc.invalidateQueries({ queryKey: ['heads'] }); }} />}

      {tree.length === 0 ? (
        <Empty>No heads yet. Add e.g. <b>Cash</b>, <b>Interest Income</b>, <b>Commission Expense</b>.</Empty>
      ) : (
        <div className="card">
          <table className="table">
            <thead><tr><th>Head</th><th>Type</th>{isAdmin && <th></th>}</tr></thead>
            <tbody>
              {tree.map((h) => (
                <tr key={h.id}>
                  <td>
                    <span style={{ paddingLeft: h.depth * 20 }} className="inline-flex items-center">
                      {h.depth > 0 && <span className="text-slate-300 mr-1">└</span>}
                      <span className={h.children.length > 0 ? 'font-semibold' : ''}>{h.name}</span>
                    </span>
                  </td>
                  <td><span className="badge bg-slate-100 text-slate-700 capitalize">{h.type}</span></td>
                  {isAdmin && (
                    <td className="text-right">
                      <button className="btn-danger" onClick={() => del.mutate(h.id)}>Deactivate</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Form({ items, onClose }: { items: Head[]; onClose: () => void }) {
  const [name, setName] = useState('');
  const [type, setType] = useState<HeadType>('asset');
  const [parentId, setParentId] = useState<string>('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Only heads of the same type can be parents — keeps the tree consistent
  const candidates = items.filter((h) => h.type === type).sort((a, b) => a.name.localeCompare(b.name));

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      await api('/heads', { method: 'POST', body: { name, type, parent_id: parentId || null } });
      onClose();
    } catch (e) { setErr((e as { message?: string }).message ?? 'Failed'); }
    finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="card p-4 mb-4 grid grid-cols-1 md:grid-cols-3 gap-3">
      <div>
        <label className="label">Name</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
      </div>
      <div>
        <label className="label">Type</label>
        <select className="input" value={type} onChange={(e) => { setType(e.target.value as HeadType); setParentId(''); }}>
          {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Parent group (optional)</label>
        <select className="input" value={parentId} onChange={(e) => setParentId(e.target.value)}>
          <option value="">— None (top-level) —</option>
          {candidates.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <p className="text-xs text-slate-500 mt-1">Only heads of the same type ({type}) can be parents.</p>
      </div>
      {err && <div className="md:col-span-3 text-sm text-red-600">{err}</div>}
      <div className="md:col-span-3 flex gap-2">
        <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create'}</button>
        <button className="btn-secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
