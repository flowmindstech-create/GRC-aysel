-- Phase 70 — Vendors use the risk matrix. Only adds columns. RUN BEFORE deploying.
ALTER TABLE vendors
  ADD COLUMN IF NOT EXISTS likelihood INT CHECK (likelihood BETWEEN 1 AND 5),
  ADD COLUMN IF NOT EXISTS impacts    JSONB DEFAULT '{}';
NOTIFY pgrst, 'reload schema';
