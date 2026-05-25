-- Loan Ledger initial schema
-- All money columns use NUMERIC(15,2). FY label is generated from the date column.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------
-- users
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email                  TEXT NOT NULL UNIQUE,
  password_hash          TEXT NOT NULL,
  role                   TEXT NOT NULL CHECK (role IN ('admin', 'operator')),
  totp_secret_encrypted  TEXT,
  totp_enabled_at        TIMESTAMPTZ,
  must_change_password   BOOLEAN NOT NULL DEFAULT false,
  active                 BOOLEAN NOT NULL DEFAULT true,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------
-- borrowers
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS borrowers (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  phone       TEXT,
  address     TEXT,
  active      BOOLEAN NOT NULL DEFAULT true,
  created_by  UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_borrowers_name ON borrowers(lower(name));

-- ------------------------------------------------------------------
-- referrers
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS referrers (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    TEXT NOT NULL,
  default_commission_pct  NUMERIC(5,2) NOT NULL DEFAULT 0,
  active                  BOOLEAN NOT NULL DEFAULT true,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------
-- account_heads (chart of accounts)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS account_heads (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN ('asset','liability','income','expense','equity')),
  parent_id  UUID REFERENCES account_heads(id),
  active     BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name)
);

-- ------------------------------------------------------------------
-- financial_years (manual close flag)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS financial_years (
  fy_label   TEXT PRIMARY KEY,
  is_closed  BOOLEAN NOT NULL DEFAULT false,
  closed_at  TIMESTAMPTZ,
  closed_by  UUID REFERENCES users(id)
);

-- ------------------------------------------------------------------
-- loans
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS loans (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  borrower_id              UUID NOT NULL REFERENCES borrowers(id),
  referrer_id              UUID REFERENCES referrers(id),
  principal                NUMERIC(15,2) NOT NULL CHECK (principal > 0),
  interest_rate_pct        NUMERIC(5,2)  NOT NULL DEFAULT 0,
  commission_pct_snapshot  NUMERIC(5,2)  NOT NULL DEFAULT 0,
  disbursed_date           DATE          NOT NULL,
  fy_label                 TEXT GENERATED ALWAYS AS (
    CASE WHEN EXTRACT(MONTH FROM disbursed_date) >= 4
      THEN EXTRACT(YEAR FROM disbursed_date)::TEXT || '-' || RIGHT((EXTRACT(YEAR FROM disbursed_date)+1)::TEXT, 2)
      ELSE (EXTRACT(YEAR FROM disbursed_date)-1)::TEXT || '-' || RIGHT(EXTRACT(YEAR FROM disbursed_date)::TEXT, 2)
    END
  ) STORED,
  status                   TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  notes                    TEXT,
  created_by               UUID REFERENCES users(id),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_loans_fy ON loans(fy_label);
CREATE INDEX IF NOT EXISTS idx_loans_borrower ON loans(borrower_id);
CREATE INDEX IF NOT EXISTS idx_loans_referrer ON loans(referrer_id);

-- ------------------------------------------------------------------
-- ledger_entries
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ledger_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id  UUID NOT NULL,
  entry_date      DATE NOT NULL,
  head_id         UUID NOT NULL REFERENCES account_heads(id),
  dr_amount       NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (dr_amount >= 0),
  cr_amount       NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (cr_amount >= 0),
  narration       TEXT,
  loan_id         UUID REFERENCES loans(id),
  referrer_id     UUID REFERENCES referrers(id),
  is_commission   BOOLEAN NOT NULL DEFAULT false,
  fy_label        TEXT GENERATED ALWAYS AS (
    CASE WHEN EXTRACT(MONTH FROM entry_date) >= 4
      THEN EXTRACT(YEAR FROM entry_date)::TEXT || '-' || RIGHT((EXTRACT(YEAR FROM entry_date)+1)::TEXT, 2)
      ELSE (EXTRACT(YEAR FROM entry_date)-1)::TEXT || '-' || RIGHT(EXTRACT(YEAR FROM entry_date)::TEXT, 2)
    END
  ) STORED,
  created_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ,
  deleted_by      UUID REFERENCES users(id),
  reversal_of_id  UUID REFERENCES ledger_entries(id),
  CHECK ( (dr_amount > 0 AND cr_amount = 0) OR (cr_amount > 0 AND dr_amount = 0) )
);
CREATE INDEX IF NOT EXISTS idx_ledger_fy ON ledger_entries(fy_label);
CREATE INDEX IF NOT EXISTS idx_ledger_head ON ledger_entries(head_id);
CREATE INDEX IF NOT EXISTS idx_ledger_loan ON ledger_entries(loan_id);
CREATE INDEX IF NOT EXISTS idx_ledger_txn ON ledger_entries(transaction_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entry_date ON ledger_entries(entry_date);

-- ------------------------------------------------------------------
-- audit_log
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID REFERENCES users(id),
  action      TEXT NOT NULL,
  table_name  TEXT NOT NULL,
  row_id      TEXT,
  before      JSONB,
  after       JSONB,
  at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_table_row ON audit_log(table_name, row_id);
CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log(at);
