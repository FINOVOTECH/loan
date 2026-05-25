import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, inr } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useShortcut } from '../../lib/shortcuts';
import { currentFyLabel, nearbyFyLabels, todayIso } from '../../lib/fy';
import { PageHeader, Empty } from '../../ui/Page';
import { ExportButtons } from '../../ui/ExportButtons';
import { fmtAmt } from '../../lib/export';

interface Head { id: string; name: string; type: string }
interface Loan { id: string; borrower_name: string }
interface Referrer { id: string; name: string }
interface LedgerRow {
  id: string; transaction_id: string; entry_date: string; head_id: string; head_name: string;
  dr_amount: string; cr_amount: string; narration: string | null;
  loan_id: string | null; borrower_name: string | null;
  referrer_name: string | null; is_commission: boolean;
  fy_label: string; reversal_of_id: string | null;
  created_by_email: string | null;
}

interface DraftLine {
  head_id: string;
  amount: string;
  side: 'dr' | 'cr';
  loan_id: string | null;
  referrer_id: string | null;
  is_commission: boolean;
}

function newLine(): DraftLine {
  return { head_id: '', amount: '', side: 'dr', loan_id: null, referrer_id: null, is_commission: false };
}

export function LedgerPage() {
  const [params, setParams] = useSearchParams();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();

  const fyFilter = params.get('fy') ?? currentFyLabel();
  const loanFilter = params.get('loan');
  const headFilter = params.get('head');

  const heads = useQuery({ queryKey: ['heads'], queryFn: () => api<{ items: Head[] }>('/heads') });
  const loans = useQuery({ queryKey: ['loans-all'], queryFn: () => api<{ items: Loan[] }>('/loans') });
  const referrers = useQuery({ queryKey: ['referrers'], queryFn: () => api<{ items: Referrer[] }>('/referrers') });

  const queryStr = useMemo(() => {
    const p = new URLSearchParams();
    p.set('fy', fyFilter);
    if (loanFilter) p.set('loan', loanFilter);
    if (headFilter) p.set('head', headFilter);
    return p.toString();
  }, [fyFilter, loanFilter, headFilter]);

  const list = useQuery({
    queryKey: ['ledger', queryStr],
    queryFn: () => api<{ items: LedgerRow[] }>(`/ledger?${queryStr}`),
  });

  // ---- Entry form state ----
  const [entryDate, setEntryDate] = useState(todayIso());
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([newLine(), newLine()]);
  const dateRef = useRef<HTMLInputElement>(null);

  useShortcut({ key: 'n', description: 'Focus entry form', group: 'Actions', handler: () => dateRef.current?.focus() }, []);
  useShortcut({ key: '+', description: 'Add line', group: 'Form', handler: () => setLines((ls) => [...ls, newLine()]) }, []);
  const postRef = useRef<(() => void) | null>(null);
  useShortcut({ key: 'Enter', ctrl: true, description: 'Post transaction', group: 'Form', handler: () => postRef.current?.() }, []);

  // Preset commission entry from URL (?prefill=commission&loan=...&amount=...&referrer=...)
  useEffect(() => {
    if (params.get('prefill') !== 'commission') return;
    if (!heads.data || !loans.data) return;
    const commissionExpense = heads.data.items.find((h) => h.type === 'expense');
    const cash = heads.data.items.find((h) => h.type === 'asset');
    const amount = params.get('amount') ?? '';
    const loanId = params.get('loan') ?? null;
    const referrerId = params.get('referrer') ?? null;
    setNarration('Commission to referrer');
    setLines([
      { head_id: commissionExpense?.id ?? '', amount, side: 'dr', loan_id: loanId, referrer_id: referrerId, is_commission: true },
      { head_id: cash?.id ?? '', amount, side: 'cr', loan_id: loanId, referrer_id: referrerId, is_commission: true },
    ]);
    // Clear the prefill query so navigation away/back doesn't re-trigger
    const next = new URLSearchParams(params);
    next.delete('prefill'); next.delete('amount'); next.delete('referrer');
    setParams(next, { replace: true });
  }, [params, heads.data, loans.data, setParams]);

  const post = useMutation({
    mutationFn: async () => {
      const cleaned = lines
        .filter((l) => l.head_id && l.amount && Number(l.amount) > 0)
        .map((l) => ({
          head_id: l.head_id,
          dr_amount: l.side === 'dr' ? Number(l.amount) : 0,
          cr_amount: l.side === 'cr' ? Number(l.amount) : 0,
          loan_id: l.loan_id || null,
          referrer_id: l.referrer_id || null,
          is_commission: l.is_commission,
        }));
      if (cleaned.length === 0) throw { message: 'Add at least one line' };
      return api('/ledger', { method: 'POST', body: { entry_date: entryDate, narration: narration || null, lines: cleaned } });
    },
    onSuccess: () => {
      setLines([newLine(), newLine()]);
      setNarration('');
      qc.invalidateQueries({ queryKey: ['ledger'] });
      qc.invalidateQueries({ queryKey: ['dash'] });
      qc.invalidateQueries({ queryKey: ['commission-top'] });
    },
  });
  postRef.current = () => post.mutate();

  const reverse = useMutation({
    mutationFn: (id: string) => api(`/ledger/${id}/reverse`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ledger'] }),
  });
  const del = useMutation({
    mutationFn: (id: string) => api(`/ledger/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ledger'] }),
  });

  const netDr = lines.reduce((s, l) => s + (l.side === 'dr' ? Number(l.amount || 0) : 0), 0);
  const netCr = lines.reduce((s, l) => s + (l.side === 'cr' ? Number(l.amount || 0) : 0), 0);
  const netDiff = netDr - netCr;

  return (
    <div>
      <PageHeader
        title="Ledger"
        actions={
          <div className="flex gap-2 items-center flex-wrap">
            <select className="input w-auto" value={fyFilter} onChange={(e) => { const p = new URLSearchParams(params); p.set('fy', e.target.value); setParams(p); }}>
              {nearbyFyLabels().map((f) => <option key={f} value={f}>FY {f}</option>)}
            </select>
            <ExportButtons
              columns={[
                { header: 'Date', value: (r: LedgerRow) => r.entry_date, width: 12 },
                { header: 'Head', value: (r: LedgerRow) => r.head_name, width: 22 },
                { header: 'Loan', value: (r: LedgerRow) => r.borrower_name ?? '', width: 22 },
                { header: 'Referrer', value: (r: LedgerRow) => r.referrer_name ?? '', width: 18 },
                { header: 'Narration', value: (r: LedgerRow) => (r.reversal_of_id ? '[REV] ' : '') + (r.narration ?? ''), width: 30 },
                { header: 'Dr', value: (r: LedgerRow) => Number(r.dr_amount) > 0 ? fmtAmt(r.dr_amount) : '', align: 'right', width: 14 },
                { header: 'Cr', value: (r: LedgerRow) => Number(r.cr_amount) > 0 ? fmtAmt(r.cr_amount) : '', align: 'right', width: 14 },
              ]}
              rows={list.data?.items ?? []}
              meta={{
                title: 'Ledger',
                subtitle: `FY ${fyFilter}`,
                filename: `ledger_${fyFilter}`,
                totals: {
                  Date: 'TOTAL',
                  Dr: fmtAmt((list.data?.items ?? []).reduce((s, r) => s + Number(r.dr_amount), 0)),
                  Cr: fmtAmt((list.data?.items ?? []).reduce((s, r) => s + Number(r.cr_amount), 0)),
                },
              }}
            />
          </div>
        }
      />

      {/* Entry form */}
      <form className="card p-4 mb-6" onSubmit={(e) => { e.preventDefault(); post.mutate(); }}>
        <div className="flex flex-col md:flex-row md:items-end gap-3 mb-3">
          <div className="md:w-44">
            <label className="label">Entry date</label>
            <input ref={dateRef} className="input" type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} required autoFocus />
          </div>
          <div className="flex-1">
            <label className="label">Narration</label>
            <input className="input" value={narration} onChange={(e) => setNarration(e.target.value)} placeholder="e.g. Interest received in cash" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Head</th><th>Side</th><th className="text-right">Amount</th>
                <th>Loan (opt.)</th><th>Referrer (opt.)</th><th></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, idx) => (
                <tr key={idx}>
                  <td className="min-w-[180px]">
                    <select className="input" value={l.head_id} onChange={(e) => updateLine(idx, { head_id: e.target.value })}>
                      <option value="">Select…</option>
                      {heads.data?.items.map((h) => <option key={h.id} value={h.id}>{h.name} ({h.type})</option>)}
                    </select>
                  </td>
                  <td>
                    <select className="input w-24" value={l.side} onChange={(e) => updateLine(idx, { side: e.target.value as 'dr' | 'cr' })}>
                      <option value="dr">Dr</option>
                      <option value="cr">Cr</option>
                    </select>
                  </td>
                  <td className="text-right">
                    <input className="input text-right tabular-nums" type="number" step="0.01" min={0} value={l.amount} onChange={(e) => updateLine(idx, { amount: e.target.value })} />
                  </td>
                  <td className="min-w-[180px]">
                    <select className="input" value={l.loan_id ?? ''} onChange={(e) => updateLine(idx, { loan_id: e.target.value || null })}>
                      <option value="">—</option>
                      {loans.data?.items.map((ln) => <option key={ln.id} value={ln.id}>{ln.borrower_name}</option>)}
                    </select>
                  </td>
                  <td className="min-w-[160px]">
                    <select className="input" value={l.referrer_id ?? ''} onChange={(e) => updateLine(idx, { referrer_id: e.target.value || null })}>
                      <option value="">—</option>
                      {referrers.data?.items.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                  </td>
                  <td>
                    <button type="button" className="btn-secondary" onClick={() => removeLine(idx)} disabled={lines.length <= 1}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between mt-3 flex-wrap gap-3">
          <button type="button" className="btn-secondary" onClick={() => setLines([...lines, newLine()])}>+ Add line</button>
          <div className="text-sm">
            Net: <span className={`tabular-nums font-medium ${netDiff === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>{inr(netDiff)}</span>
            <span className="text-slate-400 ml-2">(Dr {inr(netDr)} · Cr {inr(netCr)})</span>
          </div>
          <button className="btn-primary" type="submit" disabled={post.isPending}>{post.isPending ? 'Posting…' : 'Post transaction'}</button>
        </div>
        {post.isError && <div className="text-sm text-red-600 mt-2">{(post.error as { message?: string })?.message ?? 'Failed'}</div>}
      </form>

      {/* List */}
      {(list.data?.items ?? []).length === 0 ? (
        <Empty>No entries in this FY.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Date</th><th>Head</th><th>Loan / Referrer</th><th>Narration</th>
                <th className="text-right">Dr</th><th className="text-right">Cr</th><th></th>
              </tr>
            </thead>
            <tbody>
              {(list.data?.items ?? []).map((r) => (
                <tr key={r.id} className={r.reversal_of_id ? 'bg-amber-50' : ''}>
                  <td>{r.entry_date}</td>
                  <td>{r.head_name}{r.is_commission && <span className="badge bg-indigo-100 text-indigo-700 ml-2">commission</span>}</td>
                  <td className="text-xs text-slate-600">
                    {r.borrower_name && <div>Loan: {r.borrower_name}</div>}
                    {r.referrer_name && <div>Ref: {r.referrer_name}</div>}
                  </td>
                  <td className="text-slate-600">{r.narration ?? ''}{r.reversal_of_id && <span className="badge bg-amber-100 text-amber-700 ml-2">reversal</span>}</td>
                  <td className="text-right tabular-nums">{Number(r.dr_amount) > 0 ? inr(r.dr_amount) : ''}</td>
                  <td className="text-right tabular-nums">{Number(r.cr_amount) > 0 ? inr(r.cr_amount) : ''}</td>
                  <td className="text-right whitespace-nowrap">
                    {isAdmin && !r.reversal_of_id && (
                      <>
                        <button className="btn-secondary mr-2" onClick={() => reverse.mutate(r.id)}>Reverse</button>
                        <button className="btn-danger" onClick={() => del.mutate(r.id)}>Delete</button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  function updateLine(idx: number, patch: Partial<DraftLine>) {
    setLines(lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }
  function removeLine(idx: number) {
    setLines(lines.filter((_, i) => i !== idx));
  }
}
