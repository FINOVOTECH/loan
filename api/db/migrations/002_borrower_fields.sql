-- Borrower master expansion: PAN, alternative phone, default referrer (who gets commission)
ALTER TABLE borrowers
  ADD COLUMN IF NOT EXISTS pan         TEXT,
  ADD COLUMN IF NOT EXISTS alt_phone   TEXT,
  ADD COLUMN IF NOT EXISTS referrer_id UUID REFERENCES referrers(id);

-- PAN format: 5 letters + 4 digits + 1 letter (uppercase). Empty/NULL allowed.
ALTER TABLE borrowers
  DROP CONSTRAINT IF EXISTS borrowers_pan_format;
ALTER TABLE borrowers
  ADD CONSTRAINT borrowers_pan_format
  CHECK (pan IS NULL OR pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$');

CREATE INDEX IF NOT EXISTS idx_borrowers_pan ON borrowers(pan);
CREATE INDEX IF NOT EXISTS idx_borrowers_referrer ON borrowers(referrer_id);
