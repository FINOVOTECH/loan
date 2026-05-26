import pg from 'pg';
import 'dotenv/config';

const { Pool, types } = pg;

// Return NUMERIC as string to preserve precision; we wrap with helpers when math is needed.
types.setTypeParser(1700, (v) => v);
// Return DATE as YYYY-MM-DD string (avoid timezone-shifted JS Date).
types.setTypeParser(1082, (v) => v);

// Managed Postgres (Render/Railway/RDS) requires TLS. Enable it whenever the
// DB host isn't local, or when DATABASE_SSL=true is set explicitly. node-postgres
// doesn't always honour `sslmode=require` in the URL, so we set ssl here.
function shouldUseSsl(): false | { rejectUnauthorized: boolean } {
  if (process.env.DATABASE_SSL === 'true') return { rejectUnauthorized: false };
  if (process.env.DATABASE_SSL === 'false') return false;
  const url = process.env.DATABASE_URL ?? '';
  const isLocal = /@(localhost|127\.0\.0\.1|::1)[:/]/.test(url) || url.includes('@db:'); // docker service name
  return isLocal ? false : { rejectUnauthorized: false };
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  ssl: shouldUseSsl(),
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
