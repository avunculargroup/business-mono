-- Minute usage at a glance, for HQ's dashboard.
--
-- The honest signal of whether anyone uses Minute is when each seat last signed
-- in, and that lives in auth.users, which the authenticated role cannot read.
-- client_users.last_seen_at was meant to carry it but nothing writes it yet, so
-- it is null on every seat. This function returns counts only — no names, no
-- emails — and only to team members, so HQ can show the numbers without being
-- given a key that reads auth directly.
--
-- Magic-link sessions last, so "signed in" undercounts use: a subscriber who
-- stays signed in all week shows their last sign-in, not their last visit.

CREATE OR REPLACE FUNCTION minute_usage_summary()
RETURNS TABLE (
  active_seats      INTEGER,
  signed_in_7d      INTEGER,
  signed_in_30d     INTEGER,
  latest_sign_in_at TIMESTAMPTZ,
  accounts_total    INTEGER,
  accounts_active   INTEGER,
  accounts_invited  INTEGER,
  invites_pending   INTEGER,
  prepared_30d      INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT is_team_member() THEN
    RAISE EXCEPTION 'minute_usage_summary is for team members only'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH seats AS (
    SELECT au.last_sign_in_at AS signed_in
    FROM client_users u
    LEFT JOIN auth.users au ON au.id = u.id
    WHERE u.status = 'active'
  )
  SELECT
    (SELECT COUNT(*) FROM seats)::INTEGER,
    (SELECT COUNT(*) FROM seats WHERE signed_in > NOW() - INTERVAL '7 days')::INTEGER,
    (SELECT COUNT(*) FROM seats WHERE signed_in > NOW() - INTERVAL '30 days')::INTEGER,
    (SELECT MAX(signed_in) FROM seats),
    (SELECT COUNT(*) FROM client_accounts)::INTEGER,
    (SELECT COUNT(*) FROM client_accounts WHERE subscription_status = 'active')::INTEGER,
    (SELECT COUNT(*) FROM client_accounts WHERE subscription_status = 'invited')::INTEGER,
    (SELECT COUNT(*) FROM client_invites
       WHERE accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW())::INTEGER,
    (SELECT COUNT(*) FROM prepare_generations
       WHERE generated_at > NOW() - INTERVAL '30 days')::INTEGER;
END;
$$;

REVOKE ALL ON FUNCTION minute_usage_summary() FROM PUBLIC;
REVOKE ALL ON FUNCTION minute_usage_summary() FROM anon;
GRANT EXECUTE ON FUNCTION minute_usage_summary() TO authenticated;

COMMENT ON FUNCTION minute_usage_summary() IS
  'Counts of Minute seats, sign-ins, accounts, pending invites and Prepare documents, for HQ''s dashboard. Team members only; returns no names or emails.';
