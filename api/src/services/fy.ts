import { pool } from '../db/pool.js';

export function fyLabelFromDate(d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d) : d;
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1; // 1-12
  if (m >= 4) {
    return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
  }
  return `${y - 1}-${String(y % 100).padStart(2, '0')}`;
}

export function currentFyLabel(): string {
  return fyLabelFromDate(new Date());
}

export async function isFyClosed(fy: string): Promise<boolean> {
  const { rows } = await pool.query<{ is_closed: boolean }>(
    'SELECT is_closed FROM financial_years WHERE fy_label = $1',
    [fy],
  );
  return rows.length > 0 && rows[0].is_closed === true;
}

export async function ensureFyExists(fy: string): Promise<void> {
  await pool.query(
    'INSERT INTO financial_years (fy_label) VALUES ($1) ON CONFLICT DO NOTHING',
    [fy],
  );
}
