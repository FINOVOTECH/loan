import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, inr } from '../../lib/api';
import { PageHeader, Empty } from '../../ui/Page';
import { ExportButtons } from '../../ui/ExportButtons';
import { fmtAmt } from '../../lib/export';
import { useShortcut } from '../../lib/shortcuts';

interface Row {
  id: string; loan_id: string; seq: number; due_date: string;
  principal_due: string; interest_due: string; total_due: string;
  principal_paid: string; interest_paid: string; balance_due: string;
  status: 'overdue' | 'due_today' | 'partial' | 'upcoming';
  borrower_name: string; borrower_phone: string | null; borrower_alt_phone: string | null;
  referrer_name: string | null;
  days_until_due: number;
}

const STATUS_LABEL: Record<Row['status'], string> = {
  overdue:   'Overdue',
  due_today: 'Due today',
  partial:   'Partially paid',
  upcoming:  'Upcoming',
};
const STATUS_BADGE: Record<Row['status'], string> = {
  overdue:   'bg-red-100 text-red-700',
  due_today: 'bg-indigo-100 text-indigo-700',
  partial:   'bg-amber-100 text-amber-700',
  upcoming:  'bg-slate-100 text-slate-600',
};

export function DueAlertsPage() {
  const [windowDays, setWindowDays] = useState(7);
  const q = useQuery({
    queryKey: ['due-alerts', windowDays],
    queryFn: () => api<{
      window_days: number;
      counts: { overdue: number; due_today: number; partial: number; upcoming: number; total: number };
      overdue: Row[]; due_today: Row[]; partial: Row[]; upcoming: Row[];
      items: Row[];
    }>(`/alerts/due?window=${windowDays}`),
  });

  useShortcut({ key: 'r', description: 'Refresh alerts', group: 'Actions', handler: () => q.refetch() }, []);

  const counts = q.data?.counts ?? { overdue: 0, due_today: 0, partial: 0, upcoming: 0, total: 0 };
  const all = q.data?.items ?? [];

  return (
    <div>
      <PageHeader
        title="Due Date Alerts"
        actions={
          <div className="flex flex-wrap gap-2 items-center">
            <label className="text-xs text-slate-500">Upcoming window:</label>
            <select
              className="input w-auto"
              value={windowDays}
              onChange={(e) => setWindowDays(Number(e.target.value))}
            >
              <option value={3}>3 days</option>
              <option value={7}>7 days</option>
              <option value={14}>14 days</option>
              <option value={30}>30 days</option>
              <option value={60}>60 days</option>
            </select>
            <ExportButtons
              columns={[
                { header: 'Status', value: (r: Row) => STATUS_LABEL[r.status], width: 14 },
                { header: 'Due date', value: (r: Row) => r.due_date, width: 12 },
                { header: 'Borrower', value: (r: Row) => r.borrower_name, width: 20 },
                { header: 'Phone', value: (r: Row) => r.borrower_phone ?? '', width: 16 },
                { header: 'Alt phone', value: (r: Row) => r.borrower_alt_phone ?? '', width: 16 },
                { header: 'Installment #', value: (r: Row) => r.seq, align: 'right', width: 6 },
                { header: 'Principal', value: (r: Row) => fmtAmt(r.principal_due), align: 'right', width: 14 },
                { header: 'Interest', value: (r: Row) => fmtAmt(r.interest_due), align: 'right', width: 14 },
                { header: 'Balance', value: (r: Row) => fmtAmt(r.balance_due), align: 'right', width: 14 },
              ]}
              rows={all}
              meta={{
                title: 'Due Date Alerts',
                subtitle: `Window: ${windowDays} days · ${counts.total} alerts`,
                filename: `due_alerts_${new Date().toISOString().slice(0, 10)}`,
                totals: {
                  Status: 'TOTAL',
                  Principal: fmtAmt(all.reduce((s, r) => s + Number(r.principal_due), 0)),
                  Interest: fmtAmt(all.reduce((s, r) => s + Number(r.interest_due), 0)),
                  Balance: fmtAmt(all.reduce((s, r) => s + Number(r.balance_due), 0)),
                },
              }}
            />
          </div>
        }
      />

      {/* Counts at a glance */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <div className="kpi"><div className="kpi-label text-red-700">Overdue</div><div className="kpi-value text-red-700">{counts.overdue}</div></div>
        <div className="kpi"><div className="kpi-label text-indigo-700">Due today</div><div className="kpi-value text-indigo-700">{counts.due_today}</div></div>
        <div className="kpi"><div className="kpi-label text-amber-700">Partially paid</div><div className="kpi-value text-amber-700">{counts.partial}</div></div>
        <div className="kpi"><div className="kpi-label">Upcoming ({windowDays}d)</div><div className="kpi-value">{counts.upcoming}</div></div>
      </div>

      {all.length === 0 ? (
        <Empty>No alerts in this window. ✓</Empty>
      ) : (
        <>
          {/* Desktop table */}
          <div className="card hidden md:block overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Due date</th>
                  <th>Borrower</th>
                  <th>Phone</th>
                  <th className="text-right">Inst.</th>
                  <th className="text-right">Principal</th>
                  <th className="text-right">Interest</th>
                  <th className="text-right">Balance due</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {all.map((r) => (
                  <tr key={r.id} className={r.status === 'overdue' ? 'bg-red-50/40' : r.status === 'due_today' ? 'bg-indigo-50/40' : ''}>
                    <td>
                      <span className={`badge ${STATUS_BADGE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                      {r.status === 'overdue' && (
                        <span className="ml-2 text-xs text-red-600 font-medium">{Math.abs(r.days_until_due)}d late</span>
                      )}
                      {r.status === 'upcoming' && (
                        <span className="ml-2 text-xs text-slate-500">in {r.days_until_due}d</span>
                      )}
                    </td>
                    <td className="tabular-nums">{r.due_date}</td>
                    <td className="font-medium">{r.borrower_name}</td>
                    <td>
                      {r.borrower_phone ? (
                        <a href={`tel:${r.borrower_phone}`} className="text-brand-700 hover:underline tabular-nums">{r.borrower_phone}</a>
                      ) : '—'}
                      {r.borrower_alt_phone && (
                        <div className="text-xs text-slate-500">alt {r.borrower_alt_phone}</div>
                      )}
                    </td>
                    <td className="text-right tabular-nums">{r.seq}</td>
                    <td className="text-right tabular-nums">{inr(r.principal_due)}</td>
                    <td className="text-right tabular-nums">{inr(r.interest_due)}</td>
                    <td className="text-right tabular-nums font-semibold">{inr(r.balance_due)}</td>
                    <td>
                      <Link to={`/loans/${r.loan_id}`} className="text-brand-700 hover:underline text-sm">Open →</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden space-y-2">
            {all.map((r) => (
              <Link key={r.id} to={`/loans/${r.loan_id}`} className="card p-3 block">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-medium">{r.borrower_name}</div>
                    <div className="text-xs text-slate-500">Due {r.due_date} · #{r.seq}</div>
                    {r.borrower_phone && (
                      <a
                        href={`tel:${r.borrower_phone}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-sm text-brand-700 hover:underline tabular-nums"
                      >
                        {r.borrower_phone}
                      </a>
                    )}
                  </div>
                  <div className="text-right">
                    <span className={`badge ${STATUS_BADGE[r.status]}`}>{STATUS_LABEL[r.status]}</span>
                    <div className="font-semibold mt-1">{inr(r.balance_due)}</div>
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
