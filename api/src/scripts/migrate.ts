import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../db/pool.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// Migrations live at api/db/migrations. Works for both tsx (src/scripts) and
// compiled (dist/scripts) since both are two levels under api/.
const migrationsDir = path.resolve(__dirname, '../../db/migrations');

async function run() {
  if (!fs.existsSync(migrationsDir)) {
    throw new Error(`Migrations dir not found: ${migrationsDir}`);
  }
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const f of files) {
    const { rows } = await pool.query('SELECT 1 FROM _migrations WHERE name = $1', [f]);
    if (rows.length > 0) {
      console.log(`[migrate] skip ${f} (already applied)`);
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, f), 'utf8');
    console.log(`[migrate] applying ${f}...`);
    await pool.query('BEGIN');
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO _migrations (name) VALUES ($1)', [f]);
      await pool.query('COMMIT');
      console.log(`[migrate] applied ${f}`);
    } catch (err) {
      await pool.query('ROLLBACK');
      console.error(`[migrate] failed ${f}`);
      throw err;
    }
  }
  await pool.end();
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
