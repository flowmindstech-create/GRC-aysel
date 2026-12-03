-- Phase 68 — Compliance Risk Register: interested party + impact categories.
-- Only adds columns. RUN BEFORE deploying the code.
ALTER TABLE compliance_risks
  ADD COLUMN IF NOT EXISTS interested_party   TEXT,
  ADD COLUMN IF NOT EXISTS bureau_expectation TEXT,
  ADD COLUMN IF NOT EXISTS party_expectation  TEXT,
  ADD COLUMN IF NOT EXISTS party_type         TEXT CHECK (party_type IN ('internal','external')),
  ADD COLUMN IF NOT EXISTS process_id         UUID REFERENCES processes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS impacts            JSONB DEFAULT '{}';
NOTIFY pgrst, 'reload schema';
