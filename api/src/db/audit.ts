import type { PoolClient } from 'pg';
import { pool } from './pool.js';

export async function audit(
  client: PoolClient | null,
  userId: string | null,
  action: string,
  table: string,
  rowId: string | null,
  before: unknown,
  after: unknown,
) {
  const q = pool;
  const runner = client ?? q;
  await runner.query(
    `INSERT INTO audit_log (user_id, action, table_name, row_id, before, after)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [userId, action, table, rowId, before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null],
  );
}
