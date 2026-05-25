import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, inr } from '../../lib/api';
import { currentFyLabel, nearbyFyLabels, todayIso } from '../../lib/fy';
import { useAuth } from '../../lib/auth';
import { useShortcut } from '../../lib/shortcuts';
import { PageHeader, Empty } from '../../ui/Page';

interface LoanRow {
  id: string; principal: string; interest_rate_pct: string; commission_pct_snapshot: string;
  disbursed_date: string; fy_label: string; status: 'open' | 'closed';
  borrower_id: string; borrower_name: string;
  referrer_id: string | null; referrer_name: string | null;
}

export function LoansPage() {
  const { isAdmin } = useAuth();
  const [fy, setFy] = useState(currentFyLabel());
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['loans', fy],
    queryFn: () => api<{ items: LoanRow[] }>(`/loans?fy=${encodeURIComponent(fy)}`),
  });
  const [showNew, setShowNew] = useState(false);

  useShortcut({ key: 'n', description: 'New loan', group: 'Actions', handler: () => { if (isAdmin) setShowNew(true); } }, [isAdmin]);
  useShortcut({ key: 'Escape', description: 'Close form', group: 'Form', handler: () => setShowNew(false) }, []);

  return (
    <div>
      <PageHeader
        title="Loans"
        actions={
          <div className="flex gap-2 items-center">
            <select className="input w-auto" value={fy} onChange={(e) => setFy(e.target.value)}>
              {nearbyFyLabels().map((f) => <option key={f} value={f}>FY {f}</option>)}
            </select>
            {isAdmin && <button className="btn-primary" onClick={() => setShowNew(true)}>+ New loan</button>}
          </div>
        }
      />
      {showNew && <NewLoanForm fy={fy} onClose={() => { setShowNew(false); qc.invalidateQueries({ queryKey: ['loans', fy] }); }} />}

      {list.data?.items.length === 0 ? (
        <Empty>No loans in FY {fy}.</Empty>
      ) : (
        <>
          <div className="card hidden md:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th><th>Borrower</th><th>Referrer</th><th className="text-right">Principal</th>
                  <th className="text-right">Int %</th><th className="text-right">Comm %</th><th>Status</th><th></th>
                </tr>
              </thead>
              <tbody>
                {(list.data?.items ?? []).map((l) => (
                  <tr key={l.id}>
                    <td>{l.disbursed_date}</td>
                    <td className="font-medium">{l.borrower_name}</td>
                    <td>{l.referrer_name ?? '—'}</td>
                    <td className="text-right tabular-nums">{inr(l.principal)}</td>
                    <td className="text-right tabular-nums">{l.interest_rate_pct}%</td>
                    <td className="text-right tabular-nums">{l.commission_pct_snapshot}%</td>
                    <td><span className={`badge ${l.status === 'open' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-700'}`}>{l.status}</span></td>
                    <td><Link className="text-brand-700 hover:underline text-sm" to={`/loans/${l.id}`}>Open →</Link></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="md:hidden space-y-2">
            {(list.data?.items ?? []).map((l) => (
              <Link key={l.id} to={`/loans/${l.id}`} className="card p-3 block">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-medium">{l.borrower_name}</div>
                    <div className="text-xs text-slate-500">{l.disbursed_date} · {l.referrer_name ?? 'No referrer'}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">{inr(l.principal)}</div>
                    <div className="text-xs text-slate-500">{l.interest_rate_pct}% · comm {l.commission_pct_snapshot}%</div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

interface Option { id: string; name: string }
interface BorrowerOption extends Option { referrer_id: string | null; default_commission_pct: string | null }
interface ReferrerOption extends Option { default_commission_pct: string }

function NewLoanForm({ fy, onClose }: { fy: string; onClose: () => void }) {
  const borrowers = useQuery({ queryKey: ['borrowers'], queryFn: () => api<{ items: BorrowerOption[] }>('/borrowers') });
  const referrers = useQuery({
    queryKey: ['referrers'],
    queryFn: () => api<{ items: ReferrerOption[] }>('/referrers'),
  });
  const [borrowerId, setBorrowerId] = useState('');
  const [referrerId, setReferrerId] = useState('');
  const [principal, setPrincipal] = useState('');
  const [interestPct, setInterestPct] = useState('24');
  const [commissionPct, setCommissionPct] = useState('');
  const [disbursedDate, setDisbursedDate] = useState(todayIso());
  const [notes, setNotes] = useState('');
  // EMI schedule fields — optional. If filled, a schedule is generated
  // immediately after the loan is created.
  const [generateSchedule, setGenerateSchedule] = useState(true);
  const [tenureMonths, setTenureMonths] = useState('12');
  const [frequency, setFrequency] = useState<'monthly' | 'weekly' | 'quarterly'>('monthly');
  const [interestMethod, setInterestMethod] = useState<'reducing' | 'flat'>('reducing');
  const [firstDueDate, setFirstDueDate] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function onBorrowerChange(id: string) {
    setBorrowerId(id);
    const b = borrowers.data?.items.find((x) => x.id === id);
    if (b?.referrer_id) {
      setReferrerId(b.referrer_id);
      const r = referrers.data?.items.find((x) => x.id === b.referrer_id);
      if (r) setCommissionPct(r.default_commission_pct);
      else if (b.default_commission_pct) setCommissionPct(b.default_commission_pct);
    }
  }

  function onReferrerChange(id: string) {
    setReferrerId(id);
    const r = referrers.data?.items.find((x) => x.id === id);
    if (r) setCommissionPct(r.default_commission_pct);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      const created = await api<{ id: string }>('/loans', {
        method: 'POST',
        body: {
          borrower_id: borrowerId,
          referrer_id: referrerId || null,
          principal: Number(principal),
          interest_rate_pct: Number(interestPct),
          commission_pct_snapshot: commissionPct === '' ? undefined : Number(commissionPct),
          disbursed_date: disbursedDate,
          notes: notes || null,
        },
      });
      // Optional: kick off the EMI schedule right away.
      if (generateSchedule) {
        const due = firstDueDate || nextMonthFrom(disbursedDate);
        try {
          await api(`/loans/${created.id}/schedule`, {
            method: 'POST',
            body: {
              tenure_months: Number(tenureMonths),
              installment_frequency: frequency,
              interest_method: interestMethod,
              first_due_date: due,
            },
          });
        } catch (err) {
          // Loan was created — let the user know schedule generation failed but
          // they can retry from the loan detail page.
          setErr(`Loan created but schedule failed: ${(err as { message?: string }).message ?? 'unknown error'}`);
          setBusy(false);
          return;
        }
      }
      onClose();
    } catch (e) { setErr((e as { message?: string }).message ?? 'Failed'); }
    finally { setBusy(false); }
  }

  /** Add one calendar month to a YYYY-MM-DD date (no TZ drift). */
  function nextMonthFrom(d: string): string {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return todayIso();
    const [y, m, day] = d.split('-').map(Number);
    const next = new Date(Date.UTC(y, m, day));
    return next.toISOString().slice(0, 10);
  }

  return (
    <form onSubmit={submit} className="card p-4 mb-4 grid grid-cols-1 md:grid-cols-3 gap-3">
      <div className="md:col-span-3 text-sm text-slate-600">Creating loan for FY <b>{fy}</b> (auto-derived from disbursement date).</div>
      <div>
        <label className="label">Borrower</label>
        <select className="input" value={borrowerId} onChange={(e) => onBorrowerChange(e.target.value)} required>
          <option value="">Select…</option>
          {borrowers.data?.items.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <p className="text-xs text-slate-500 mt-1">
          Don't see them? <a href="/masters/borrowers" className="text-brand-700 hover:underline">Create borrower</a> first.
        </p>
      </div>
      <div>
        <label className="label">Referrer (optional)</label>
        <select className="input" value={referrerId} onChange={(e) => onReferrerChange(e.target.value)}>
          <option value="">—</option>
          {referrers.data?.items.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Disbursed date</label>
        <input className="input" type="date" value={disbursedDate} onChange={(e) => setDisbursedDate(e.target.value)} required />
      </div>
      <div>
        <label className="label">Principal (₹)</label>
        <input className="input" type="number" step="0.01" min={0.01} value={principal} onChange={(e) => setPrincipal(e.target.value)} required />
      </div>
      <div>
        <label className="label">Interest rate %</label>
        <input className="input" type="number" step="0.01" min={0} max={100} value={interestPct} onChange={(e) => setInterestPct(e.target.value)} required />
      </div>
      <div>
        <label className="label">Commission % (snapshot)</label>
        <input className="input" type="number" step="0.01" min={0} max={100} value={commissionPct} onChange={(e) => setCommissionPct(e.target.value)} placeholder="defaults to referrer's" />
      </div>
      <div className="md:col-span-3">
        <label className="label">Notes</label>
        <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      {/* Installment schedule (optional) */}
      <div className="md:col-span-3 border-t border-slate-200 pt-3 mt-1">
        <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={generateSchedule}
            onChange={(e) => setGenerateSchedule(e.target.checked)}
          />
          Generate installment schedule
        </label>
        <p className="text-xs text-slate-500 mt-1">
          Auto-creates due dates with principal + interest split using reducing-balance EMI. Untick to enter ledger entries manually.
        </p>
      </div>
      {generateSchedule && (
        <>
          <div>
            <label className="label">Tenure</label>
            <div className="flex gap-2">
              <input
                className="input"
                type="number"
                min={1}
                max={600}
                value={tenureMonths}
                onChange={(e) => setTenureMonths(e.target.value)}
                required={generateSchedule}
              />
              <select
                className="input w-32"
                value={frequency}
                onChange={(e) => setFrequency(e.target.value as 'monthly' | 'weekly' | 'quarterly')}
              >
                <option value="monthly">Monthly</option>
                <option value="weekly">Weekly</option>
                <option value="quarterly">Quarterly</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">Interest method</label>
            <select
              className="input"
              value={interestMethod}
              onChange={(e) => setInterestMethod(e.target.value as 'reducing' | 'flat')}
            >
              <option value="reducing">Reducing balance (EMI)</option>
              <option value="flat">Flat (even split)</option>
            </select>
          </div>
          <div>
            <label className="label">First installment due</label>
            <input
              className="input"
              type="date"
              value={firstDueDate}
              onChange={(e) => setFirstDueDate(e.target.value)}
              placeholder="defaults to 1 month from disbursement"
            />
            <p className="text-xs text-slate-500 mt-1">Defaults to 1 month after disbursement if left blank.</p>
          </div>
        </>
      )}
      {err && <div className="md:col-span-3 text-sm text-red-600">{err}</div>}
      <div className="md:col-span-3 flex gap-2">
        <button className="btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Create loan'}</button>
        <button className="btn-secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
