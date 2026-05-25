import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, inr } from '../../lib/api';
import { currentFyLabel, nearbyFyLabels } from '../../lib/fy';
import { PageHeader, Empty } from '../../ui/Page';
import { ExportButtons } from '../../ui/ExportButtons';
import { fmtAmt } from '../../lib/export';

interface Row { id: string; name: string; type: string; total_dr: string; total_cr: string; balance: string }

export function HeadBalancesReport() {
  const [fy, setFy] = useState(currentFyLabel());
  const q = useQuery({
    queryKey: ['head-balances', fy],
    queryFn: () => api<{ fy: string; items: Row[] }>(`/reports/head-balances?fy=${encodeURIComponent(fy)}`),
  });

  const rows = q.data?.items ?? [];
  const totals = rows.reduce(
    (acc, r) => ({
      total_dr: acc.total_dr + Number(r.total_dr),
      total_cr: acc.total_cr + Number(r.total_cr),
      balance: acc.balance + Number(r.balance),
    }),
    { total_dr: 0, total_cr: 0, balance: 0 },
  );

  return (
    <div>
      <PageHeader
        title="Head Balances"
        actions={
          <div className="flex flex-wrap gap-2 items-center">
            <select className="input w-auto" value={fy} onChange={(e) => setFy(e.target.value)}>
              {nearbyFyLabels().map((f) => <option key={f} value={f}>FY {f}</option>)}
            </select>
            <ExportButtons
              columns={[
                { header: 'Head', value: (r: Row) => r.name, width: 30 },
                { header: 'Type', value: (r: Row) => r.type, width: 12 },
                { header: 'Total Dr', value: (r: Row) => fmtAmt(r.total_dr), align: 'right', width: 15 },
                { header: 'Total Cr', value: (r: Row) => fmtAmt(r.total_cr), align: 'right', width: 15 },
                { header: 'Balance', value: (r: Row) => fmtAmt(r.balance), align: 'right', width: 15 },
              ]}
              rows={rows}
              meta={{
                title: 'Head Balances',
                subtitle: `FY ${fy}`,
                filename: `head_balances_${fy}`,
                totals: { 'Head': 'TOTAL', 'Total Dr': fmtAmt(totals.total_dr), 'Total Cr': fmtAmt(totals.total_cr), 'Balance': fmtAmt(totals.balance) },
              }}
            />
          </div>
        }
      />
      {(q.data?.items ?? []).length === 0 ? (
        <Empty>No active heads.</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th>Head</th><th>Type</th><th className="text-right">Total Dr</th><th className="text-right">Total Cr</th><th className="text-right">Balance (Dr − Cr)</th></tr>
            </thead>
            <tbody>
              {(q.data?.items ?? []).map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.name}</td>
                  <td><span className="badge bg-slate-100 text-slate-700 capitalize">{r.type}</span></td>
                  <td className="text-right tabular-nums">{inr(r.total_dr)}</td>
                  <td className="text-right tabular-nums">{inr(r.total_cr)}</td>
                  <td className="text-right tabular-nums font-medium">{inr(r.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
