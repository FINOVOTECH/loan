import type { Column, ExportMeta } from '../lib/export';
import { exportExcel, exportPdf } from '../lib/export';

interface Props<T> {
  columns: Column<T>[];
  rows: T[];
  meta: ExportMeta;
  disabled?: boolean;
}

export function ExportButtons<T>({ columns, rows, meta, disabled }: Props<T>) {
  const empty = disabled || rows.length === 0;
  return (
    <div className="inline-flex gap-2">
      <button
        type="button"
        onClick={() => exportExcel(columns, rows, meta)}
        className="btn-secondary"
        disabled={empty}
        title="Download as Excel (.xlsx)"
      >
        <span>↓</span> Excel
      </button>
      <button
        type="button"
        onClick={() => exportPdf(columns, rows, meta)}
        className="btn-secondary"
        disabled={empty}
        title="Download as PDF"
      >
        <span>↓</span> PDF
      </button>
    </div>
  );
}
