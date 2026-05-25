import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, inr } from '../../lib/api';
import { currentFyLabel, nearbyFyLabels } from '../../lib/fy';
import { PageHeader, Empty } from '../../ui/Page';
import { ExportButtons } from '../../ui/ExportButtons';
import { fmtAmt } from '../../lib/export';

type Bucket = 'year' | 'month' | 'week' | 'day';
type Scope = 'fy' | 'all';

interface Summary {
  total_loans_count: number;
  total_disbursed: string;
  open_loans_count: number;
  open_loan_book: string;
  closed_loans_count: number;
  distinct_borrowers: number;
  interest_booked: string;
  interest_received: string;
  interest_pending: string;
  loans_with_interest_received: number;
  commission_total: string;
  commission_paid: string;
  commission_outstanding: string;
}

interface BucketRow {
  bucket: string;
  loans_count: number;
  total_disbursed: string;
  distinct_borrowers: number;
}

interface AnalyticsResp {
  scope: Scope; fy: string | null; bucket: Bucket;
  summary: Summary;
  disbursement_buckets: BucketRow[];
}

const BUCKETS: { key: Bucket; label: string }[] = [
  { key: 'year', label: 'Year' },
  { key: 'month', label: 'Month' },
  { key: 'week', label: 'Week' },
  { key: 'day', label: 'Day' },
];

export function AnalyticsReport() {
  const [scope, setScope] = useState<Scope>('fy');
  const [fy, setFy] = useState(currentFyLabel());
  const [bucket, setBucket] = useState<Bucket>('month');

  const qs = new URLSearchParams({ scope, bucket });
  if (scope === 'fy') qs.set('fy', fy);

  const q = useQuery({
    queryKey: ['analytics', scope, fy, bucket],
    queryFn: () => api<AnalyticsResp>(`/reports/analytics?${qs.toString()}`),
  });

  const s = q.data?.summary;
  const maxDisbursed = Math.max(1, ...(q.data?.disbursement_buckets ?? []).map((b) => Number(b.total_disbursed)));

  return (
    <div>
      <PageHeader
        title="Analytics"
        actions={
          <div className="flex flex-wrap gap-2 items-center">
            <select className="input w-auto" value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
              <option value="fy">By FY</option>
              <option value="all">All time</option>
            </select>
            {scope === 'fy' && (
              <select className="input w-auto" value={fy} onChange={(e) => setFy(e.target.value)}>
                {nearbyFyLabels().map((f) => <option key={f} value={f}>FY {f}</option>)}
              </select>
            )}
            <ExportButtons
              columns={[
                { header: bucket === 'year' ? 'Year' : bucket === 'month' ? 'Month' : bucket === 'week' ? 'Week' : 'Day', value: (r: BucketRow) => r.bucket, width: 14 },
                { header: 'Loans', value: (r: BucketRow) => r.loans_count, align: 'right', width: 10 },
                { header: 'Borrowers', value: (r: BucketRow) => r.distinct_borrowers, align: 'right', width: 12 },
                { header: 'Disbursed', value: (r: BucketRow) => fmtAmt(r.total_disbursed), align: 'right', width: 18 },
              ]}
              rows={q.data?.disbursement_buckets ?? []}
              meta={{
                title: `Disbursement by ${bucket}`,
                subtitle: scope === 'fy' ? `FY ${fy}` : 'All time',
                filename: `disbursement_${bucket}_${scope === 'fy' ? fy : 'all'}`,
                totals: {
                  [bucket === 'year' ? 'Year' : bucket === 'month' ? 'Month' : bucket === 'week' ? 'Week' : 'Day']: 'TOTAL',
                  Loans: (q.data?.disbursement_buckets ?? []).reduce((s2, b) => s2 + b.loans_count, 0),
                  Disbursed: fmtAmt(s?.total_disbursed),
                },
              }}
            />
          </div>
        }
      />

      {/* Book KPIs */}
      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Loan book</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="kpi"><div className="kpi-label">Total disbursed</div><div className="kpi-value">{inr(s?.total_disbursed)}</div></div>
        <div className="kpi"><div className="kpi-label">Open loan book</div><div className="kpi-value">{inr(s?.open_loan_book)}</div></div>
        <div className="kpi"><div className="kpi-label">Loans (count)</div><div className="kpi-value">{s?.total_loans_count ?? '—'}</div><div className="text-xs text-slate-500">{s?.open_loans_count} open · {s?.closed_loans_count} closed</div></div>
        <div className="kpi"><div className="kpi-label">Distinct borrowers</div><div className="kpi-value">{s?.distinct_borrowers ?? '—'}</div></div>
      </div>

      {/* Interest KPIs */}
      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Interest</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="kpi"><div className="kpi-label">Generated (booked)</div><div className="kpi-value">{inr(s?.interest_booked)}</div></div>
        <div className="kpi"><div className="kpi-label">Received</div><div className="kpi-value">{inr(s?.interest_received)}</div></div>
        <div className="kpi"><div className="kpi-label">Due (pending)</div><div className="kpi-value">{inr(s?.interest_pending)}</div></div>
        <div className="kpi"><div className="kpi-label">Loans paying</div><div className="kpi-value">{s?.loans_with_interest_received ?? '—'}</div><div className="text-xs text-slate-500">received any interest</div></div>
      </div>

      {/* Commission KPIs */}
      <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">Commission on interest</h2>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-6">
        <div className="kpi"><div className="kpi-label">Total earned</div><div className="kpi-value">{inr(s?.commission_total)}</div></div>
        <div className="kpi"><div className="kpi-label">Paid</div><div className="kpi-value">{inr(s?.commission_paid)}</div></div>
        <div className="kpi"><div className="kpi-label">Outstanding</div><div className="kpi-value">{inr(s?.commission_outstanding)}</div></div>
      </div>

      {/* Disbursement bucket */}
      <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Disbursement by</h2>
        <div className="inline-flex rounded-md border border-slate-300 overflow-hidden bg-white">
          {BUCKETS.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => setBucket(b.key)}
              className={`px-3 py-1.5 text-sm ${bucket === b.key ? 'bg-brand-600 text-white' : 'text-slate-700 hover:bg-slate-50'}`}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      {(q.data?.disbursement_buckets ?? []).length === 0 ? (
        <Empty>No disbursements in this scope.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>{labelFor(bucket)}</th>
                <th className="text-right">Loans</th>
                <th className="text-right">Borrowers</th>
                <th className="text-right">Disbursed</th>
                <th className="w-1/3">Trend</th>
              </tr>
            </thead>
            <tbody>
              {(q.data?.disbursement_buckets ?? []).map((b) => {
                const pct = (Number(b.total_disbursed) / maxDisbursed) * 100;
                return (
                  <tr key={b.bucket}>
                    <td className="font-medium">{b.bucket}</td>
                    <td className="text-right tabular-nums">{b.loans_count}</td>
                    <td className="text-right tabular-nums">{b.distinct_borrowers}</td>
                    <td className="text-right tabular-nums">{inr(b.total_disbursed)}</td>
                    <td>
                      <div className="h-2 rounded bg-slate-100 overflow-hidden">
                        <div className="h-full bg-brand-500" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 font-semibold">
                <td>Total</td>
                <td className="text-right tabular-nums">
                  {(q.data?.disbursement_buckets ?? []).reduce((s2, b) => s2 + b.loans_count, 0)}
                </td>
                <td></td>
                <td className="text-right tabular-nums">{inr(s?.total_disbursed)}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}

function labelFor(b: Bucket): string {
  switch (b) { case 'year': return 'Year'; case 'month': return 'Month'; case 'week': return 'Week'; case 'day': return 'Day'; }
}
