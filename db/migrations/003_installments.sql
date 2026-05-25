-- Installment schedules with reducing-balance interest + due-date tracking.

-- Extend the loans table with tenure/frequency/interest-method/first-due fields.
ALTER TABLE loans
  ADD COLUMN IF NOT EXISTS tenure_months          INT,
  ADD COLUMN IF NOT EXISTS installment_frequency  TEXT DEFAULT 'monthly'
    CHECK (installment_frequency IS NULL OR installment_frequency IN ('monthly','weekly','quarterly','custom')),
  ADD COLUMN IF NOT EXISTS interest_method        TEXT DEFAULT 'reducing'
    CHECK (interest_method IS NULL OR interest_method IN ('reducing','flat','manual')),
  ADD COLUMN IF NOT EXISTS first_due_date         DATE,
  ADD COLUMN IF NOT EXISTS emi_amount             NUMERIC(15,2);

-- Installments: one row per scheduled payment.
CREATE TABLE IF NOT EXISTS loan_installments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id         UUID NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  seq             INT  NOT NULL CHECK (seq >= 1),
  due_date        DATE NOT NULL,
  principal_due   NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (principal_due >= 0),
  interest_due    NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (interest_due >= 0),
  total_due       NUMERIC(15,2) GENERATED ALWAYS AS (principal_due + interest_due) STORED,
  outstanding_after NUMERIC(15,2),       -- principal outstanding immediately after this row
  principal_paid  NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (principal_paid >= 0),
  interest_paid   NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (interest_paid >= 0),
  paid_at         TIMESTAMPTZ,
  notes           TEXT,
  fy_label        TEXT GENERATED ALWAYS AS (
    CASE WHEN EXTRACT(MONTH FROM due_date) >= 4
      THEN EXTRACT(YEAR FROM due_date)::TEXT || '-' || RIGHT((EXTRACT(YEAR FROM due_date)+1)::TEXT, 2)
      ELSE (EXTRACT(YEAR FROM due_date)-1)::TEXT || '-' || RIGHT(EXTRACT(YEAR FROM due_date)::TEXT, 2)
    END
  ) STORED,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (loan_id, seq)
);
CREATE INDEX IF NOT EXISTS idx_inst_due_date ON loan_installments(due_date);
CREATE INDEX IF NOT EXISTS idx_inst_loan ON loan_installments(loan_id);
CREATE INDEX IF NOT EXISTS idx_inst_fy ON loan_installments(fy_label);

-- View: computed status (upcoming / due_today / overdue / partial / paid) so the
-- alerts query is dead simple. Recomputed on every read since it depends on now().
CREATE OR REPLACE VIEW loan_installment_status AS
SELECT
  i.*,
  l.borrower_id,
  l.referrer_id,
  l.principal AS loan_principal,
  l.status AS loan_status,
  CASE
    WHEN (i.principal_paid + i.interest_paid) >= (i.principal_due + i.interest_due) THEN 'paid'
    WHEN (i.principal_paid + i.interest_paid) > 0 THEN 'partial'
    WHEN i.due_date = CURRENT_DATE THEN 'due_today'
    WHEN i.due_date < CURRENT_DATE THEN 'overdue'
    ELSE 'upcoming'
  END AS status,
  GREATEST(0, (i.principal_due + i.interest_due) - (i.principal_paid + i.interest_paid)) AS balance_due
FROM loan_installments i
JOIN loans l ON l.id = i.loan_id;
