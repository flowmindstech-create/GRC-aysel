-- phase71 — RAS cədvəli 30.11.2026 versiyası (şəkillər) ilə əvəz olunur
-- 1) şəkildə olmayan RAS-017..021 silinir  2) köhnə qeydlər silinir  3) Q1-Q3 rəqəmləri
DELETE FROM kri_items WHERE kri_id IN ('RAS-017','RAS-018','RAS-019','RAS-020','RAS-021');
UPDATE kri_items SET note = NULL WHERE kri_id LIKE 'RAS-%';
UPDATE kri_items SET period_values = '{"Q1":[0,0,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-001';
UPDATE kri_items SET period_values = '{"Q1":[0,0,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-002';
UPDATE kri_items SET period_values = '{"Q1":[0,0.43,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-003';
UPDATE kri_items SET period_values = '{"Q1":[0,0,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-004';
UPDATE kri_items SET period_values = '{"Q1":[0,0.43,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-005';
UPDATE kri_items SET period_values = '{"Q1":[0,0,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-006';
UPDATE kri_items SET period_values = '{"Q1":[0,1,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-007';
UPDATE kri_items SET period_values = '{"Q1":[0,0.43,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-008';
UPDATE kri_items SET period_values = '{"Q1":[0.01,0.006,0.006],"Q2":[0.011,0.0075,0.005],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-009';
UPDATE kri_items SET period_values = '{"Q1":[0.08,0.0424,0.0089],"Q2":[0.01,0.0078,0.0929],"Q3":[0.0864,0.0851,0.0631]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-010';
UPDATE kri_items SET period_values = '{"Q1":[0.0087,0.0088,0],"Q2":[0,0.0086,0.0086],"Q3":[0.0084,0.0085,0.0086]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-011';
UPDATE kri_items SET period_values = '{"Q1":[0.037,0.037,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-012';
UPDATE kri_items SET period_values = '{"Q1":[0,0,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-013';
UPDATE kri_items SET period_values = '{"Q1":[0,0,0],"Q2":[0,0,0],"Q3":[0,0,0]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-014';
UPDATE kri_items SET period_values = '{"Q1":[441.9,622.9,512.271054565941],"Q2":[494.941416898454,921.4,956.6],"Q3":[478.4,906,768.9]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-015';
UPDATE kri_items SET period_values = '{"Q1":[0.0044,0.0044,0.0044],"Q2":[0.004,0.004,0.004],"Q3":[0.004,0.004,0.004]}'::jsonb, updated_at = now() WHERE kri_id = 'RAS-016';

SELECT kri_id, name, note, period_values FROM kri_items ORDER BY kri_id;
