# Loan Ledger

Standalone loan-management web app: borrowers, loans, manual credit/debit ledger against a user-defined chart of accounts, referrer commission tracking, FY-wise reports.

Stack: React + Vite + TS (frontend), Node + Express + TS (backend), PostgreSQL 16. Auth: email/password + TOTP 2FA. Roles: Admin / Operator.

## Quick start

```bash
cp .env.example .env
docker compose up -d                 # Postgres on :5432, Adminer on :8080
cd api && npm install && npm run migrate && npm run seed
cd ../web && npm install
# In two terminals:
cd api && npm run dev                # http://localhost:4000
cd web && npm run dev                # http://localhost:5173
```

Default admin (from `.env`): `admin@example.com` / `Admin@12345` — change on first login.

## Layout

- `api/db/migrations/` — SQL schema (single source of truth)
- `api/` — Express REST API
- `web/` — React frontend
- `docker-compose.yml` — local Postgres + Adminer

## Key features

- Manual credit/debit ledger with `transaction_id` grouping and optional contra head
- Indian FY (April–March) auto-tagged via generated columns
- Reversal (creates inverse entry) and rule-based delete (same-day Admin)
- Closed FYs are immutable except via reversal
- Audit log on every mutation
- Mobile-first responsive UI
# loan
