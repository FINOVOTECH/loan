import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api, inr } from '../lib/api';
import { currentFyLabel } from '../lib/fy';
import { PageHeader } from '../ui/Page';

interface DashboardKPI { fy: string; total_disbursed_fy: string; open_loans: number; interest_received_fy: string; }
interface CommissionDue { items: { referrer_name: string; borrower_name: string; commission_due: string; }[] }
interface AlertsResp {
  counts: { overdue: number; due_today: number; partial: number; upcoming: number; total: number };
  overdue: { id: string; loan_id: string; borrower_name: string; borrower_phone: string | null; due_date: string; balance_due: string; days_until_due: number }[];
  due_today: typeof undefined extends never ? unknown : unknown;
}

export function Dashboard() {
  const fy = currentFyLabel();
  const kpi = useQuery({ queryKey: ['dash', fy], queryFn: () => api<DashboardKPI>(`/reports/dashboard?fy=${fy}`) });
  const com = useQuery({ queryKey: ['commission-top', fy], queryFn: () => api<CommissionDue>(`/reports/commission-due?fy=${fy}`) });
  const alerts = useQuery({
    queryKey: ['alerts-dashboard'],
    queryFn: () => api<AlertsResp>('/alerts/due?window=7'),
  });

  const alertCounts = alerts.data?.counts ?? { overdue: 0, due_today: 0, partial: 0, upcoming: 0, total: 0 };
  const overdueTop = (alerts.data as unknown as { overdue?: { id: string; loan_id: string; borrower_name: string; borrower_phone: string | null; due_date: string; balance_due: string; days_until_due: number }[] })?.overdue ?? [];

  return (
    <div>
      <PageHeader title={`Dashboard · FY ${fy}`} />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        <div className="kpi"><div className="kpi-label">Disbursed (FY)</div><div className="kpi-value">{inr(kpi.data?.total_disbursed_fy)}</div></div>
        <div className="kpi"><div className="kpi-label">Interest received (FY)</div><div className="kpi-value">{inr(kpi.data?.interest_received_fy)}</div></div>
        <div className="kpi"><div className="kpi-label">Open loans</div><div className="kpi-value">{kpi.data?.open_loans ?? '—'}</div></div>
        <Link to="/alerts" className="kpi block hover:shadow-md transition">
          <div className="kpi-label text-red-700">Overdue installments</div>
          <div className="kpi-value text-red-700">{alertCounts.overdue}</div>
          <div className="text-xs text-slate-500 mt-0.5">
            {alertCounts.due_today} due today · {alertCounts.upcoming} upcoming (7d)
          </div>
        </Link>
      </div>

      {/* Overdue list (top 5) */}
      {overdueTop.length > 0 && (
        <div className="card overflow-x-auto mb-6">
          <div className="p-3 border-b border-slate-200 flex items-center justify-between">
            <div className="font-medium text-red-700">Overdue installments</div>
            <Link to="/alerts" className="text-sm text-brand-700 hover:underline">View all →</Link>
          </div>
          <table className="table">
            <thead>
              <tr><th>Due</th><th>Borrower</th><th>Phone</th><th className="text-right">Days late</th><th className="text-right">Balance</th></tr>
            </thead>
            <tbody>
              {overdueTop.slice(0, 5).map((r) => (
                <tr key={r.id}>
                  <td className="tabular-nums">{r.due_date}</td>
                  <td className="font-medium">
                    <Link to={`/loans/${r.loan_id}`} className="hover:underline">{r.borrower_name}</Link>
                  </td>
                  <td>{r.borrower_phone ? <a href={`tel:${r.borrower_phone}`} className="text-brand-700 hover:underline tabular-nums">{r.borrower_phone}</a> : '—'}</td>
                  <td className="text-right tabular-nums text-red-700 font-medium">{Math.abs(r.days_until_due)}d</td>
                  <td className="text-right tabular-nums font-semibold">{inr(r.balance_due)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="card overflow-x-auto">
        <div className="p-3 border-b border-slate-200 flex items-center justify-between">
          <div className="font-medium text-slate-800">Commission due</div>
          <Link to="/reports/commission" className="text-sm text-brand-700 hover:underline">View all →</Link>
        </div>
        {(com.data?.items ?? []).length === 0 ? (
          <div className="p-6 text-sm text-slate-500 text-center">No commission outstanding in this FY.</div>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Referrer</th><th>Borrower</th><th className="text-right">Due</th></tr>
            </thead>
            <tbody>
              {com.data!.items.slice(0, 5).map((r, i) => (
                <tr key={i}>
                  <td>{r.referrer_name}</td>
                  <td>{r.borrower_name}</td>
                  <td className="text-right tabular-nums">{inr(r.commission_due)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
