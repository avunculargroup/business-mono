-- ============================================================
-- The Register is corporate-only
-- ============================================================
-- Minute has two editions, keyed by client_accounts.client_type. The Register
-- belongs to the corporate edition only. The nav hides it from trustees and the
-- middleware refuses the route; this is the third layer, so a page that forgot
-- the edition still cannot show a trustee a row.
--
-- Spec: docs/features/client-app/client-edition-config-spec.md (Route access,
-- layer 3). Precedent: the Library policy filters on client_type in the
-- database for the same reason (20260911050000_client_library.sql).
--
-- Every subscriber policy on a Register table gains
-- `AND current_client_type() = 'corporate'`; each is otherwise restated exactly
-- as its latest definition. The vocabulary tables (holding_bases,
-- source_classes, field_source_minimums) hold no entity data and keep their
-- policies.

-- ------------------------------------------------------------
-- current_client_type()
-- ------------------------------------------------------------
-- Mirrors current_client_account_id(): the active user's account, filtered on
-- status, so a disabled seat loses access on its next request. NULL for staff,
-- for a disabled user, and for anon — it reads auth.uid().
--
-- Left callable by anon, as current_client_account_id() is: RLS policies call
-- it and a policy runs as the querying role, so revoking it would turn an empty
-- result into a permission error on every anon read. It is on ANON_CALLABLE in
-- packages/db/src/migrations.test.ts with that reason.

CREATE OR REPLACE FUNCTION current_client_type()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ca.client_type
  FROM client_users cu
  JOIN client_accounts ca ON ca.id = cu.account_id
  WHERE cu.id = auth.uid() AND cu.status = 'active';
$$;

REVOKE ALL ON FUNCTION current_client_type() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION current_client_type() TO authenticated;

COMMENT ON FUNCTION current_client_type() IS
  'Edition (client_type) for the current subscriber session, NULL for staff, disabled users and anon. Gates corporate-only tables such as the Register.';


-- ------------------------------------------------------------
-- research_companies
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "research_companies_client_read" ON research_companies;
CREATE POLICY "research_companies_client_read" ON research_companies
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND current_client_type() = 'corporate'
    AND review_state = 'internal'
    AND client_cleared = TRUE
  );


-- ------------------------------------------------------------
-- research_company_facts
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "research_company_facts_client_read" ON research_company_facts;
CREATE POLICY "research_company_facts_client_read" ON research_company_facts
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND current_client_type() = 'corporate'
    AND review_state = 'internal'
    AND EXISTS (
      SELECT 1 FROM research_companies rc
      WHERE rc.id = research_company_facts.company_id
        AND rc.review_state = 'internal'
        AND rc.client_cleared = TRUE
    )
    AND EXISTS (
      SELECT 1 FROM field_source_minimums f
      WHERE f.field_key = research_company_facts.field_key
        AND f.client_fact_class = 'implementation'
    )
  );


-- ------------------------------------------------------------
-- treasury_events
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "treasury_events_client_read" ON treasury_events;
CREATE POLICY "treasury_events_client_read" ON treasury_events
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND current_client_type() = 'corporate'
    AND review_state = 'internal'
    AND EXISTS (
      SELECT 1 FROM research_companies rc
      WHERE rc.id = treasury_events.company_id
        AND rc.review_state = 'internal'
        AND rc.client_cleared = TRUE
    )
  );


-- ------------------------------------------------------------
-- company_listings
-- ------------------------------------------------------------

DROP POLICY IF EXISTS "company_listings_client_read" ON company_listings;
CREATE POLICY "company_listings_client_read" ON company_listings
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND current_client_type() = 'corporate'
    AND EXISTS (
      SELECT 1 FROM research_companies rc
      WHERE rc.id = company_listings.company_id
        AND rc.review_state = 'internal'
        AND rc.client_cleared = TRUE
    )
  );
