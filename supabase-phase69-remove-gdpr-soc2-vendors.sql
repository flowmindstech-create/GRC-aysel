-- Phase 69 — remove GDPR / SOC 2 controls and the CloudSync / Payroll vendors.
-- IRREVERSIBLE apart from the _bak tables. Run STEP 1 alone first and check the list.

-- STEP 1 — preview (deletes nothing). test_runs / issues / mappings are removed
-- together with the control (ON DELETE CASCADE).
SELECT c.control_id, c.framework, c.title,
  (SELECT count(*) FROM control_test_runs t WHERE t.control_id = c.id) AS test_runs,
  (SELECT count(*) FROM control_issues i WHERE i.control_id = c.id) AS issues,
  (SELECT count(*) FROM control_mappings m WHERE m.control_id = c.id) AS mappings,
  (SELECT count(*) FROM obligation_control_links o WHERE o.control_id = c.id) AS obligations,
  (SELECT count(*) FROM process_control_links p WHERE p.control_id = c.id) AS processes
FROM controls c WHERE c.framework IN ('gdpr','soc2') ORDER BY 2, 1;
SELECT id, name, status FROM vendors WHERE name ILIKE '%cloudsync%' OR name ILIKE '%payroll%';

-- STEP 2 — backup + delete. Select everything from BEGIN to COMMIT and run.
BEGIN;
CREATE TABLE _bak69_controls AS SELECT * FROM controls WHERE framework IN ('gdpr','soc2');
CREATE TABLE _bak69_test_runs AS SELECT * FROM control_test_runs WHERE control_id IN (SELECT id FROM _bak69_controls);
CREATE TABLE _bak69_issues AS SELECT * FROM control_issues WHERE control_id IN (SELECT id FROM _bak69_controls);
CREATE TABLE _bak69_mappings AS SELECT * FROM control_mappings WHERE control_id IN (SELECT id FROM _bak69_controls);
CREATE TABLE _bak69_obligation_links AS SELECT * FROM obligation_control_links WHERE control_id IN (SELECT id FROM _bak69_controls);
CREATE TABLE _bak69_process_links AS SELECT * FROM process_control_links WHERE control_id IN (SELECT id FROM _bak69_controls);
CREATE TABLE _bak69_vendors AS SELECT * FROM vendors WHERE name ILIKE '%cloudsync%' OR name ILIKE '%payroll%';
-- No policies: the backups are invisible to the app
ALTER TABLE _bak69_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE _bak69_test_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE _bak69_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE _bak69_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE _bak69_obligation_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE _bak69_process_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE _bak69_vendors ENABLE ROW LEVEL SECURITY;
DELETE FROM controls WHERE id IN (SELECT id FROM _bak69_controls);
DELETE FROM vendors WHERE id IN (SELECT id FROM _bak69_vendors);
COMMIT;
