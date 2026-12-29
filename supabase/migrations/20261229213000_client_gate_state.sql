-- One query for Minute's access gate
--
-- Every Minute navigation asked the same questions twice, once in the
-- middleware and once in the page: is this session an active subscriber,
-- which edition is their account, and have they acknowledged the active
-- Service Statement. That was three table reads in the middleware and up to
-- four more in the page, each a round trip to the database.
--
-- This function answers all three in one. It is SECURITY INVOKER, so it reads
-- as the caller under the same RLS policies the separate queries met:
-- client_users_self (which goes through current_client_account_id(), so a
-- disabled seat sees no row), client_accounts_self, client_disclosures_own_read
-- and compliance_documents_client_read. It grants nothing the caller could not
-- already read, and a caller with no visible client_users row gets no row.
--
-- disclosure_current is true only when an acknowledgement exists for the
-- version of the active Service Statement. None active means false for
-- everyone, which fails closed as the gate always has.
-- idx_compliance_documents_one_active keeps it to one active version.

CREATE OR REPLACE FUNCTION client_gate_state()
RETURNS TABLE (
  account_id         UUID,
  status             TEXT,
  client_type        TEXT,
  disclosure_current BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT
    u.account_id,
    u.status,
    a.client_type,
    EXISTS (
      SELECT 1
      FROM compliance_documents d
      JOIN client_disclosures c
        ON c.document_version = d.version
       AND c.client_user_id = u.id
      WHERE d.doc_type = 'service_statement'
        AND d.status = 'active'
    ) AS disclosure_current
  FROM client_users u
  LEFT JOIN client_accounts a ON a.id = u.account_id
  WHERE u.id = auth.uid();
$$;

REVOKE ALL ON FUNCTION client_gate_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION client_gate_state() TO authenticated;

COMMENT ON FUNCTION client_gate_state() IS
  'Minute gate state for the calling session: seat, status, edition and whether the active Service Statement is acknowledged. Invoker rights, so RLS applies as for the separate reads it replaces.';
