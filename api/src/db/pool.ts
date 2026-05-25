import pg from 'pg';
import 'dotenv/config';

const { Pool, types } = pg;

// Return NUMERIC as string to preserve precision; we wrap with helpers when math is needed.
types.setTypeParser(1700, (v) => v);
// Return DATE as YYYY-MM-DD string (avoid timezone-shifted JS Date).
types.setTypeParser(1082, (v) => v);

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
});

export async function withTx<T>(fn: (client: pg.PoolClient) => Promise<T>, isolation?: 'SERIALIZABLE'): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (isolation === 'SERIALIZABLE') {
      await client.query('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE');
    }
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
