import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, inr } from '../../lib/api';
import { currentFyLabel, nearbyFyLabels } from '../../lib/fy';
import { PageHeader, Empty } from '../../ui/Page';
import { ExportButtons } from '../../ui/ExportButtons';
import { fmtAmt } from '../../lib/export';

interface Row {
  referrer_id: string; referrer_name: string;
  loan_id: string; borrower_name: string;
  commission_pct: string; interest_received: string;
  commission_total: string; commission_posted: string; commission_due: string;
}

export function CommissionDueReport() {
  const [fy, setFy] = useState(currentFyLabel());
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ['commission-due', fy],
    queryFn: () => api<{ fy: string; items: Row[] }>(`/reports/commission-due?fy=${encodeURIComponent(fy)}`),
  });

  function postCommission(r: Row) {
    const params = new URLSearchParams({
      prefill: 'commission', amount: r.commission_due, loan: r.loan_id, referrer: r.referrer_id, fy,
    });
    nav(`/ledger?${params.toString()}`);
  }

  return (
    <div>
      <PageHeader
        title="Commission Due"
        actions={
          <div className="flex flex-wrap gap-2 items-center">
            <select className="input w-auto" value={fy} onChange={(e) => setFy(e.target.value)}>
              {nearbyFyLabels().map((f) => <option key={f} value={f}>FY {f}</option>)}
            </select>
            <ExportButtons
              columns={[
                { header: 'Referrer', value: (r: Row) => r.referrer_name, width: 22 },
                { header: 'Borrower', value: (r: Row) => r.borrower_name, width: 22 },
                { header: 'Commission %', value: (r: Row) => r.commission_pct, align: 'right', width: 14 },
                { header: 'Interest received', value: (r: Row) => fmtAmt(r.interest_received), align: 'right', width: 16 },
                { header: 'Total commission', value: (r: Row) => fmtAmt(r.commission_total), align: 'right', width: 16 },
                { header: 'Posted', value: (r: Row) => fmtAmt(r.commission_posted), align: 'right', width: 14 },
                { header: 'Due', value: (r: Row) => fmtAmt(r.commission_due), align: 'right', width: 14 },
              ]}
              rows={q.data?.items ?? []}
              meta={{
                title: 'Commission Due',
                subtitle: `FY ${fy}`,
                filename: `commission_due_${fy}`,
                totals: {
                  Referrer: 'TOTAL',
                  'Interest received': fmtAmt((q.data?.items ?? []).reduce((s, r) => s + Number(r.interest_received), 0)),
                  'Total commission': fmtAmt((q.data?.items ?? []).reduce((s, r) => s + Number(r.commission_total), 0)),
                  Posted: fmtAmt((q.data?.items ?? []).reduce((s, r) => s + Number(r.commission_posted), 0)),
                  Due: fmtAmt((q.data?.items ?? []).reduce((s, r) => s + Number(r.commission_due), 0)),
                },
              }}
            />
          </div>
        }
      />
      {(q.data?.items ?? []).length === 0 ? (
        <Empty>No commission outstanding.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th>Referrer</th><th>Borrower (loan)</th><th className="text-right">Commission %</th>
                <th className="text-right">Interest received</th><th className="text-right">Total commission</th>
                <th className="text-right">Already posted</th><th className="text-right">Due</th><th></th>
              </tr>
            </thead>
            <tbody>
              {(q.data?.items ?? []).map((r) => (
                <tr key={`${r.referrer_id}-${r.loan_id}`}>
                  <td className="font-medium">{r.referrer_name}</td>
                  <td>{r.borrower_name}</td>
                  <td className="text-right tabular-nums">{r.commission_pct}%</td>
                  <td className="text-right tabular-nums">{inr(r.interest_received)}</td>
                  <td className="text-right tabular-nums">{inr(r.commission_total)}</td>
                  <td className="text-right tabular-nums">{inr(r.commission_posted)}</td>
                  <td className="text-right tabular-nums font-semibold">{inr(r.commission_due)}</td>
                  <td className="text-right">
                    {Number(r.commission_due) > 0 && (
                      <button className="btn-primary" onClick={() => postCommission(r)}>Post commission</button>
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
}
