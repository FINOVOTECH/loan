import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, inr } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { PageHeader } from '../../ui/Page';
import { ExportButtons } from '../../ui/ExportButtons';
import { fmtAmt } from '../../lib/export';

interface Loan {
  id: string; principal: string; interest_rate_pct: string; commission_pct_snapshot: string;
  disbursed_date: string; fy_label: string; status: 'open' | 'closed';
  borrower_name: string; referrer_name: string | null; notes: string | null;
  tenure_months: number | null; installment_frequency: string | null;
  interest_method: string | null; emi_amount: string | null; first_due_date: string | null;
}
interface LedgerLine {
  id: string; entry_date: string; dr_amount: string; cr_amount: string; narration: string | null;
  head_name: string; head_type: string; referrer_name: string | null; is_commission: boolean; reversal_of_id: string | null;
}
interface Installment {
  id: string; seq: number; due_date: string;
  principal_due: string; interest_due: string; total_due: string;
  principal_paid: string; interest_paid: string; balance_due: string;
  outstanding_after: string | null;
  status: 'upcoming' | 'due_today' | 'overdue' | 'partial' | 'paid';
  paid_at: string | null; notes: string | null;
}

export function LoanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const loan = useQuery({ queryKey: ['loan', id], queryFn: () => api<Loan>(`/loans/${id}`) });
  const ledger = useQuery({ queryKey: ['loan-ledger', id], queryFn: () => api<{ items: LedgerLine[] }>(`/reports/loan-ledger/${id}`) });
  const installments = useQuery({
    queryKey: ['installments', id],
    queryFn: () => api<{ items: Installment[] }>(`/loans/${id}/installments`),
  });
  const [showSchedule, setShowSchedule] = useState(false);

  const closeLoan = useMutation({
    mutationFn: () => api(`/loans/${id}`, { method: 'PATCH', body: { status: 'closed' } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['loan', id] }),
  });
  const reopen = useMutation({
    mutationFn: () => api(`/loans/${id}`, { method: 'PATCH', body: { status: 'open' } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['loan', id] }),
  });

  if (!loan.data) return <div className="p-4 text-sm text-slate-500">Loading…</div>;
  const l = loan.data;

  return (
    <div>
      <PageHeader
        title={`Loan · ${l.borrower_name}`}
        actions={
          <div className="flex flex-wrap gap-2 items-center">
            <Link to={`/ledger?loan=${l.id}`} className="btn-secondary">Post entry</Link>
            <ExportButtons
              columns={[
                { header: 'Date', value: (r: LedgerLine) => r.entry_date, width: 12 },
                { header: 'Head', value: (r: LedgerLine) => r.head_name, width: 22 },
                { header: 'Narration', value: (r: LedgerLine) => (r.reversal_of_id ? '[REV] ' : '') + (r.narration ?? ''), width: 30 },
                { header: 'Dr', value: (r: LedgerLine) => Number(r.dr_amount) > 0 ? fmtAmt(r.dr_amount) : '', align: 'right', width: 14 },
                { header: 'Cr', value: (r: LedgerLine) => Number(r.cr_amount) > 0 ? fmtAmt(r.cr_amount) : '', align: 'right', width: 14 },
              ]}
              rows={ledger.data?.items ?? []}
              meta={{
                title: `Loan statement — ${l.borrower_name}`,
                subtitle: `Principal ${inr(l.principal)} · Rate ${l.interest_rate_pct}% · FY ${l.fy_label}`,
                filename: `loan_${l.borrower_name.replace(/\s+/g, '_')}_${l.fy_label}`,
                totals: {
                  Date: 'TOTAL',
                  Dr: fmtAmt((ledger.data?.items ?? []).reduce((s, r) => s + Number(r.dr_amount), 0)),
                  Cr: fmtAmt((ledger.data?.items ?? []).reduce((s, r) => s + Number(r.cr_amount), 0)),
                },
              }}
            />
            {isAdmin && (l.status === 'open'
              ? <button className="btn-danger" onClick={() => closeLoan.mutate()}>Close loan</button>
              : <button className="btn-secondary" onClick={() => reopen.mutate()}>Reopen</button>)}
          </div>
        }
      />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="kpi"><div className="kpi-label">Principal</div><div className="kpi-value">{inr(l.principal)}</div></div>
        <div className="kpi"><div className="kpi-label">Interest rate</div><div className="kpi-value">{l.interest_rate_pct}%</div></div>
        <div className="kpi"><div className="kpi-label">Commission %</div><div className="kpi-value">{l.commission_pct_snapshot}%</div></div>
        <div className="kpi"><div className="kpi-label">FY</div><div className="kpi-value">{l.fy_label}</div></div>
      </div>
      <div className="card p-3 mb-4 text-sm">
        <div><span className="text-slate-500">Disbursed:</span> {l.disbursed_date}</div>
        <div><span className="text-slate-500">Referrer:</span> {l.referrer_name ?? '—'}</div>
        <div><span className="text-slate-500">Status:</span> {l.status}</div>
        {l.notes && <div><span className="text-slate-500">Notes:</span> {l.notes}</div>}
      </div>

      {/* Installment schedule */}
      <div className="card mb-4 overflow-x-auto">
        <div className="p-3 border-b flex items-center justify-between flex-wrap gap-2">
          <div className="font-medium">
            Installment schedule
            {l.emi_amount && (
              <span className="ml-3 text-xs text-slate-500">
                EMI <span className="font-semibold text-slate-700">{inr(l.emi_amount)}</span> ·
                {' '}{l.tenure_months ?? '?'} {l.installment_frequency ?? 'months'} ·
                {' '}{l.interest_method ?? 'manual'}
              </span>
            )}
          </div>
          {isAdmin && (
            <button className="btn-secondary" onClick={() => setShowSchedule(true)}>
              {(installments.data?.items.length ?? 0) > 0 ? 'Regenerate schedule' : 'Generate schedule'}
            </button>
          )}
        </div>
        {(installments.data?.items.length ?? 0) === 0 ? (
          <div className="p-6 text-sm text-slate-500 text-center">No schedule yet. Click "Generate schedule" to create one.</div>
        ) : (
          <ScheduleTable items={installments.data!.items} loanId={l.id} onPaid={() => {
            installments.refetch();
            ledger.refetch();
          }} />
        )}
      </div>

      {showSchedule && (
        <ScheduleModal
          loanId={l.id}
          disbursedDate={l.disbursed_date}
          existing={installments.data?.items.length ?? 0}
          onClose={() => { setShowSchedule(false); installments.refetch(); loan.refetch(); }}
        />
      )}

      <div className="card overflow-x-auto">
        <div className="p-3 border-b font-medium">Loan ledger</div>
        {(ledger.data?.items ?? []).length === 0 ? (
          <div className="p-6 text-sm text-slate-500 text-center">No entries against this loan yet.</div>
        ) : (
          <table className="table">
            <thead><tr><th>Date</th><th>Head</th><th>Narration</th><th className="text-right">Dr</th><th className="text-right">Cr</th></tr></thead>
            <tbody>
              {(ledger.data?.items ?? []).map((row) => (
                <tr key={row.id} className={row.reversal_of_id ? 'bg-amber-50' : ''}>
                  <td>{row.entry_date}</td>
                  <td>{row.head_name}{row.is_commission && <span className="badge bg-indigo-100 text-indigo-700 ml-2">commission</span>}</td>
                  <td className="text-slate-500">{row.narration ?? ''}</td>
                  <td className="text-right tabular-nums">{Number(row.dr_amount) > 0 ? inr(row.dr_amount) : ''}</td>
                  <td className="text-right tabular-nums">{Number(row.cr_amount) > 0 ? inr(row.cr_amount) : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ScheduleTable + PaymentModal                                       */
/* ------------------------------------------------------------------ */

const STATUS_BADGE: Record<Installment['status'], string> = {
  paid:      'bg-emerald-100 text-emerald-700',
  partial:   'bg-amber-100 text-amber-700',
  overdue:   'bg-red-100 text-red-700',
  due_today: 'bg-indigo-100 text-indigo-700',
  upcoming:  'bg-slate-100 text-slate-600',
};

function ScheduleTable({ items, loanId, onPaid }: { items: Installment[]; loanId: string; onPaid: () => void }) {
  const [paying, setPaying] = useState<Installment | null>(null);
  return (
    <>
      <table className="table">
        <thead>
          <tr>
            <th>#</th><th>Due</th>
            <th className="text-right">Principal</th>
            <th className="text-right">Interest</th>
            <th className="text-right">Total</th>
            <th className="text-right">Paid</th>
            <th className="text-right">Balance</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {items.map((r) => (
            <tr key={r.id}>
              <td className="tabular-nums">{r.seq}</td>
              <td>{r.due_date}</td>
              <td className="text-right tabular-nums">{inr(r.principal_due)}</td>
              <td className="text-right tabular-nums">{inr(r.interest_due)}</td>
              <td className="text-right tabular-nums font-medium">{inr(r.total_due)}</td>
              <td className="text-right tabular-nums">{inr(Number(r.principal_paid) + Number(r.interest_paid))}</td>
              <td className="text-right tabular-nums">{inr(r.balance_due)}</td>
              <td><span className={`badge ${STATUS_BADGE[r.status]}`}>{r.status.replace('_', ' ')}</span></td>
              <td>
                {r.status !== 'paid' && (
                  <button className="btn-secondary text-xs" onClick={() => setPaying(r)}>Record payment</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-slate-50 font-semibold">
            <td colSpan={2}>Total</td>
            <td className="text-right tabular-nums">{inr(items.reduce((s, r) => s + Number(r.principal_due), 0))}</td>
            <td className="text-right tabular-nums">{inr(items.reduce((s, r) => s + Number(r.interest_due), 0))}</td>
            <td className="text-right tabular-nums">{inr(items.reduce((s, r) => s + Number(r.total_due), 0))}</td>
            <td className="text-right tabular-nums">{inr(items.reduce((s, r) => s + Number(r.principal_paid) + Number(r.interest_paid), 0))}</td>
            <td className="text-right tabular-nums">{inr(items.reduce((s, r) => s + Number(r.balance_due), 0))}</td>
            <td colSpan={2}></td>
          </tr>
        </tfoot>
      </table>
      {paying && <PaymentModal installment={paying} loanId={loanId} onClose={() => setPaying(null)} onPaid={() => { setPaying(null); onPaid(); }} />}
    </>
  );
}

function PaymentModal({ installment, loanId, onClose, onPaid }: {
  installment: Installment; loanId: string; onClose: () => void; onPaid: () => void;
}) {
  const principalRemaining = Math.max(0, Number(installment.principal_due) - Number(installment.principal_paid));
  const interestRemaining  = Math.max(0, Number(installment.interest_due)  - Number(installment.interest_paid));
  const [principal, setPrincipal] = useState(principalRemaining.toFixed(2));
  const [interest,  setInterest]  = useState(interestRemaining.toFixed(2));
  const [paidOn, setPaidOn] = useState(new Date().toISOString().slice(0, 10));
  const [autoPost, setAutoPost] = useState(true);
  const [cashHead, setCashHead]  = useState('');
  const [pHead, setPHead]        = useState('');
  const [iHead, setIHead]        = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const heads = useQuery({
    queryKey: ['heads'],
    queryFn: () => api<{ items: { id: string; name: string; type: string }[] }>('/heads'),
  });
  const cashOptions  = (heads.data?.items ?? []).filter((h) => h.type === 'asset');
  const incOptions   = (heads.data?.items ?? []).filter((h) => h.type === 'income');
  // Principal is recovered into an asset head reduction OR a liability/equity head depending on accounting policy.
  // For simplicity offer all heads.

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const body: Record<string, unknown> = {
        principal_amount: Number(principal),
        interest_amount:  Number(interest),
        paid_on: paidOn,
      };
      if (autoPost) {
        if (!cashHead) throw { message: 'Pick a cash/bank head for the auto ledger posting' };
        body.cash_head_id = cashHead;
        if (Number(principal) > 0) body.principal_head_id = pHead || undefined;
        if (Number(interest)  > 0) body.interest_head_id  = iHead || undefined;
      }
      await api(`/installments/${installment.id}/pay`, { method: 'POST', body });
      onPaid();
    } catch (e) { setErr((e as { message?: string }).message ?? 'Failed'); }
    finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={submit} className="bg-white rounded-lg shadow-xl max-w-lg w-full p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-semibold text-slate-800 mb-1">Record payment</h2>
        <p className="text-xs text-slate-500 mb-4">
          Installment #{installment.seq} · due {installment.due_date} · balance {inr(installment.balance_due)}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Principal received</label>
            <input className="input text-right tabular-nums" type="number" step="0.01" min={0} value={principal} onChange={(e) => setPrincipal(e.target.value)} />
            <p className="text-xs text-slate-400 mt-0.5">due {inr(principalRemaining)}</p>
          </div>
          <div>
            <label className="label">Interest received</label>
            <input className="input text-right tabular-nums" type="number" step="0.01" min={0} value={interest} onChange={(e) => setInterest(e.target.value)} />
            <p className="text-xs text-slate-400 mt-0.5">due {inr(interestRemaining)}</p>
          </div>
          <div className="col-span-2">
            <label className="label">Paid on</label>
            <input className="input" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} />
          </div>
        </div>
        <div className="mt-3 border-t pt-3">
          <label className="inline-flex items-center gap-2 text-sm">
            <input type="checkbox" checked={autoPost} onChange={(e) => setAutoPost(e.target.checked)} />
            Also post ledger entries automatically
          </label>
          {autoPost && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
              <div>
                <label className="label">Cash/Bank head (Dr)</label>
                <select className="input" value={cashHead} onChange={(e) => setCashHead(e.target.value)}>
                  <option value="">Select…</option>
                  {cashOptions.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </div>
              <div>
                <label className="label">Principal contra (Cr)</label>
                <select className="input" value={pHead} onChange={(e) => setPHead(e.target.value)}>
                  <option value="">— (skip) —</option>
                  {(heads.data?.items ?? []).map((h) => <option key={h.id} value={h.id}>{h.name} ({h.type})</option>)}
                </select>
                <p className="text-xs text-slate-400 mt-0.5">e.g. "Loans Given" asset</p>
              </div>
              <div>
                <label className="label">Interest income head (Cr)</label>
                <select className="input" value={iHead} onChange={(e) => setIHead(e.target.value)}>
                  <option value="">— (skip) —</option>
                  {incOptions.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
                </select>
              </div>
            </div>
          )}
        </div>
        {err && <div className="text-sm text-red-600 mt-3">{err}</div>}
        <div className="mt-4 flex gap-2 justify-end">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Record'}</button>
        </div>
      </form>
    </div>
  );
}

function ScheduleModal({ loanId, disbursedDate, existing, onClose }: {
  loanId: string; disbursedDate: string; existing: number; onClose: () => void;
}) {
  const [tenure, setTenure] = useState('12');
  const [frequency, setFrequency] = useState<'monthly' | 'weekly' | 'quarterly'>('monthly');
  const [method, setMethod] = useState<'reducing' | 'flat'>('reducing');
  const [firstDue, setFirstDue] = useState(() => {
    const [y, m, d] = disbursedDate.split('-').map(Number);
    const next = new Date(Date.UTC(y, m, d));
    return next.toISOString().slice(0, 10);
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      await api(`/loans/${loanId}/schedule`, {
        method: 'POST',
        body: {
          tenure_months: Number(tenure),
          installment_frequency: frequency,
          interest_method: method,
          first_due_date: firstDue,
          replace: existing > 0,
        },
      });
      onClose();
    } catch (e) { setErr((e as { message?: string }).message ?? 'Failed'); }
    finally { setBusy(false); }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4" onClick={onClose}>
      <form onSubmit={submit} className="bg-white rounded-lg shadow-xl max-w-md w-full p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-semibold text-slate-800 mb-1">{existing > 0 ? 'Regenerate schedule' : 'Generate schedule'}</h2>
        {existing > 0 && <p className="text-xs text-amber-700 mb-3">⚠ This will delete the existing {existing} installments and recreate them. Not allowed if any installment already has a payment.</p>}
        <div className="grid grid-cols-2 gap-3 mt-2">
          <div>
            <label className="label">Tenure</label>
            <input className="input" type="number" min={1} max={600} value={tenure} onChange={(e) => setTenure(e.target.value)} />
          </div>
          <div>
            <label className="label">Frequency</label>
            <select className="input" value={frequency} onChange={(e) => setFrequency(e.target.value as 'monthly' | 'weekly' | 'quarterly')}>
              <option value="monthly">Monthly</option>
              <option value="weekly">Weekly</option>
              <option value="quarterly">Quarterly</option>
            </select>
          </div>
          <div>
            <label className="label">Interest method</label>
            <select className="input" value={method} onChange={(e) => setMethod(e.target.value as 'reducing' | 'flat')}>
              <option value="reducing">Reducing balance (EMI)</option>
              <option value="flat">Flat</option>
            </select>
          </div>
          <div>
            <label className="label">First due date</label>
            <input className="input" type="date" value={firstDue} onChange={(e) => setFirstDue(e.target.value)} required />
          </div>
        </div>
        {err && <div className="text-sm text-red-600 mt-3">{err}</div>}
        <div className="mt-4 flex gap-2 justify-end">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Generating…' : 'Generate'}</button>
        </div>
      </form>
    </div>
  );
}
