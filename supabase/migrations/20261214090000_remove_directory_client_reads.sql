-- ============================================================
-- REMOVE THE DIRECTORY'S SUBSCRIBER READS
-- ============================================================
-- Depends on: 20260911030000_directory_and_signals.sql,
--             20260912060000_close_advisor_client_read.sql
--
-- The Directory left Minute in December 2026 (client edition config,
-- step 5), and How we make money no longer lists arrangements from
-- commercial_relationships. Nothing in apps/client reads these three
-- tables now, and a grant that outlives the code that needed it is
-- the shape boundary.test.ts exists to catch: wiring it up later
-- would look like using a permission rather than making a decision.
--
-- What stays:
--   - The team policies on all three tables. products_services and
--     advisors_partners are the internal vendor registers, and
--     Signals and wallet watch run on them.
--   - ecosystem_changes_client_read. Signals reads ecosystem_changes,
--     and carries entity_name on the row, so it never needed
--     products_services.
--   - no_fees_mvp on commercial_relationships. The rule outlives the
--     page that published the table; How we make money states it.
--   - products_services.is_financial_product and its columns, which
--     are internal classification data.
-- ============================================================

DROP POLICY IF EXISTS "products_services_client_read" ON products_services;
DROP POLICY IF EXISTS "advisors_partners_client_disclosure_read" ON advisors_partners;
DROP POLICY IF EXISTS "commercial_relationships_client_read" ON commercial_relationships;

COMMENT ON TABLE commercial_relationships IS
  'Commercial or reciprocal arrangements between BTS and a provider or partner, including zero-fee ones. Team only since 20261214090000; no_fees_mvp still forbids fees.';

COMMENT ON COLUMN products_services.is_financial_product IS
  'DAP or TCP under s764A(1) as amended April 2026. Internal classification; the Directory that used it for subscribers was removed in December 2026.';

-- Verify (expects no rows):
--   SELECT tablename, policyname FROM pg_policies
--    WHERE tablename IN ('products_services', 'advisors_partners', 'commercial_relationships')
--      AND policyname NOT LIKE '%\_team';
