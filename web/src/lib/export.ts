import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface Column<T> {
  /** Column header text */
  header: string;
  /** Function or key to extract value from a row */
  value: (row: T) => string | number | null | undefined;
  /** Optional: alignment hint for PDF — 'left' | 'right' | 'center' */
  align?: 'left' | 'right' | 'center';
  /** Optional: width in characters for Excel column auto-sizing */
  width?: number;
}

export interface ExportMeta {
  /** Title shown at top of the PDF and used as Excel sheet name */
  title: string;
  /** Subtitle / scope line, e.g. "FY 2026-27" */
  subtitle?: string;
  /** File base name (without extension), e.g. "head_balances_2026-27" */
  filename: string;
  /** Footer line for PDF, e.g. "Generated 2026-05-18 · LoanLedger" */
  footer?: string;
  /** Optional totals row appended to both formats */
  totals?: Record<string, string | number>;
}

function val<T>(c: Column<T>, r: T): string {
  const v = c.value(r);
  if (v === null || v === undefined) return '';
  return String(v);
}

/** Build a 2D array of strings: header row + data rows (+ optional totals row). */
function buildRows<T>(columns: Column<T>[], rows: T[], totals?: ExportMeta['totals']): string[][] {
  const out: string[][] = [];
  out.push(columns.map((c) => c.header));
  for (const r of rows) out.push(columns.map((c) => val(c, r)));
  if (totals) {
    out.push(columns.map((c) => (totals[c.header] !== undefined ? String(totals[c.header]) : '')));
  }
  return out;
}

export function exportExcel<T>(columns: Column<T>[], rows: T[], meta: ExportMeta) {
  const sheetName = meta.title.slice(0, 31); // Excel limit
  const data = buildRows(columns, rows, meta.totals);
  const ws = XLSX.utils.aoa_to_sheet(data);
  // Column widths
  ws['!cols'] = columns.map((c) => ({ wch: c.width ?? Math.max(c.header.length + 2, 12) }));
  // Freeze header
  ws['!freeze'] = { ySplit: 1 };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${meta.filename}.xlsx`);
}

export function exportPdf<T>(columns: Column<T>[], rows: T[], meta: ExportMeta) {
  const doc = new jsPDF({ orientation: columns.length > 5 ? 'landscape' : 'portrait', unit: 'pt' });

  // Title
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(meta.title, 40, 40);
  if (meta.subtitle) {
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120);
    doc.text(meta.subtitle, 40, 56);
    doc.setTextColor(0);
  }

  // Build body
  const head = [columns.map((c) => c.header)];
  const body: string[][] = rows.map((r) => columns.map((c) => val(c, r)));
  const foot: string[][] | undefined = meta.totals
    ? [columns.map((c) => (meta.totals![c.header] !== undefined ? String(meta.totals![c.header]) : ''))]
    : undefined;

  autoTable(doc, {
    startY: meta.subtitle ? 72 : 60,
    head,
    body,
    foot,
    styles: { fontSize: 9, cellPadding: 4 },
    headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [241, 245, 249], textColor: 30, fontStyle: 'bold' },
    columnStyles: Object.fromEntries(
      columns.map((c, i) => [i, { halign: c.align ?? 'left' }]),
    ),
    didDrawPage: (data) => {
      // Footer
      const pageCount = doc.getNumberOfPages();
      const pageSize = doc.internal.pageSize;
      const pageHeight = pageSize.height ?? pageSize.getHeight();
      doc.setFontSize(8);
      doc.setTextColor(140);
      const footerText = meta.footer ?? `Generated ${new Date().toLocaleString('en-IN')} · LoanLedger`;
      doc.text(footerText, 40, pageHeight - 20);
      doc.text(`Page ${data.pageNumber} of ${pageCount}`, pageSize.width - 80, pageHeight - 20);
      doc.setTextColor(0);
    },
  });

  doc.save(`${meta.filename}.pdf`);
}

/** Format a numeric INR amount as a clean string for tables (no symbol). */
export function fmtAmt(v: string | number | null | undefined): string {
  if (v === null || v === undefined || v === '') return '';
  const n = typeof v === 'string' ? Number(v) : v;
  if (!Number.isFinite(n)) return String(v);
  return n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
