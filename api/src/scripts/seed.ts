import 'dotenv/config';
import argon2 from 'argon2';
import { pool } from '../db/pool.js';

async function run() {
  const email = process.env.SEED_ADMIN_EMAIL ?? 'admin@example.com';
  const password = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@12345';
  const { rows } = await pool.query('SELECT id FROM users WHERE lower(email) = lower($1)', [email]);
  if (rows.length > 0) {
    console.log(`[seed] admin ${email} already exists`);
  } else {
    const hash = await argon2.hash(password);
    await pool.query(
      `INSERT INTO users (email, password_hash, role, must_change_password) VALUES ($1, $2, 'admin', true)`,
      [email, hash],
    );
    console.log(`[seed] created admin ${email} (password from env)`);
  }
  await pool.end();
}

run().catch((e) => { console.error(e); process.exit(1); });
