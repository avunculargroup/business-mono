-- ============================================================
-- Minute usage counts
-- ============================================================
-- Three questions the go/no-go review asks, none of which had an
-- answer: when was each subscriber last here, which sections do they
-- open, and do they export /prepare packs.
--
-- Counts only. Nothing here can hold a sentence a subscriber wrote:
--
--   client_section_visits  a seat, a section from a closed list, and
--                          a day. No text column, no URL, no query
--                          string, no referrer.
--   prepare_generations    already records event = 'exported' with
--                          the facts BTS served. This migration only
--                          adds which seat did it. Pack prose stays on
--                          the device; the export is a Blob built in
--                          the browser and nothing about it is sent.
--
-- Section visits are the app's third write. ClientWriteRepository's
-- own comment asks that a third write be the moment to check the
-- not-advice boundary is still architectural. It is: the only value
-- a subscriber controls is `section`, and the CHECK below refuses
-- anything outside the list.
--
-- One row per seat, section and UTC day. A repeat visit the same day
-- hits the unique index and is dropped by the adapter, so the table
-- counts "days on which this section was opened" rather than page
-- loads. That is the unit the go/no-go metric needs ("opened the
-- Brief this week"), and it means a subscriber who leaves a tab open
-- and refreshes it all afternoon is one visit, not forty.
-- ============================================================


-- ------------------------------------------------------------
-- client_section_visits
-- ------------------------------------------------------------

CREATE TABLE client_section_visits (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id  UUID NOT NULL DEFAULT auth.uid()
                  REFERENCES client_users(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL
                  REFERENCES client_accounts(id) ON DELETE CASCADE,

  -- Mirrors CLIENT_SECTIONS in packages/data/src/repositories/client.ts.
  -- apps/client/lib/usage.test.ts reads this list back out of this
  -- file and fails if the two disagree.
  section         TEXT NOT NULL
                  CHECK (section IN (
                    'brief',
                    'reference',
                    'editions',
                    'indicators',
                    'signals',
                    'register',
                    'library',
                    'prepare',
                    'account'
                  )),

  visited_on      DATE NOT NULL DEFAULT CURRENT_DATE,
  visited_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (client_user_id, section, visited_on)
);

CREATE INDEX idx_client_section_visits_on ON client_section_visits(visited_on DESC);
CREATE INDEX idx_client_section_visits_account ON client_section_visits(account_id);

COMMENT ON TABLE client_section_visits IS
  'One row per Minute seat, section and UTC day the section was opened. Counts only: no text column. Subscribers insert their own rows and cannot read any; only team members read.';

ALTER TABLE client_section_visits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "client_section_visits_team" ON client_section_visits
  FOR ALL USING (is_team_member());

-- Insert only, own seat, own account. No SELECT policy for
-- subscribers: nothing in Minute reads this back, so nothing should
-- be able to.
CREATE POLICY "client_section_visits_own_insert" ON client_section_visits
  FOR INSERT WITH CHECK (
    client_user_id = auth.uid()
    AND account_id = current_client_account_id()
  );


-- ------------------------------------------------------------
-- last_seen_at, kept by trigger
-- ------------------------------------------------------------
-- client_users.last_seen_at has existed since 20260911020000 and
-- v_client_subscriptions and /clients both read it, but nothing ever
-- wrote it. Subscribers get no UPDATE on client_users (that would let
-- a seat change its own status), so a definer trigger on the visit
-- insert sets it instead.
--
-- Accurate to the first open of a section on a day, because a repeat
-- open that day inserts nothing. Close enough for a churn signal
-- measured in weeks.
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION touch_client_last_seen()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE client_users
     SET last_seen_at = NEW.visited_at
   WHERE id = NEW.client_user_id
     AND (last_seen_at IS NULL OR last_seen_at < NEW.visited_at);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION touch_client_last_seen() FROM PUBLIC;
REVOKE ALL ON FUNCTION touch_client_last_seen() FROM anon, authenticated;

CREATE TRIGGER client_section_visits_last_seen
  AFTER INSERT ON client_section_visits
  FOR EACH ROW EXECUTE FUNCTION touch_client_last_seen();


-- ------------------------------------------------------------
-- prepare_generations: which seat
-- ------------------------------------------------------------
-- The table was account-level because its job is recall ("who
-- received it"). Usage is per subscriber, so the seat is added.
-- Nullable, and no auth.uid() default: rows written before this have
-- no seat, and a team member is never a client_users row, so a
-- default would fail the foreign key on any team insert. The adapter
-- states the seat; the policy below checks it.
-- ------------------------------------------------------------

ALTER TABLE prepare_generations
  ADD COLUMN client_user_id UUID
  REFERENCES client_users(id) ON DELETE SET NULL;

CREATE INDEX idx_prepare_generations_user ON prepare_generations(client_user_id);

-- The insert policy now also pins the seat, so one subscriber cannot
-- record an export against a colleague on the same account.
DROP POLICY "prepare_generations_own_insert" ON prepare_generations;

CREATE POLICY "prepare_generations_own_insert" ON prepare_generations
  FOR INSERT WITH CHECK (
    account_id = current_client_account_id()
    AND client_user_id = auth.uid()
  );


-- ------------------------------------------------------------
-- v_client_usage — one row per seat
-- ------------------------------------------------------------
-- Days on which each section was opened in the last 28 days, packs
-- exported, and last seen. Team-only in practice: security_invoker,
-- and a subscriber can read neither visits nor other seats.
-- ------------------------------------------------------------

CREATE VIEW v_client_usage WITH (security_invoker = true) AS
  SELECT
    u.id                         AS client_user_id,
    u.full_name,
    u.status                     AS seat_status,
    a.id                         AS account_id,
    a.display_name               AS account_name,
    a.client_type,
    u.last_seen_at,
    COUNT(v.id) FILTER (WHERE v.section = 'brief')    AS brief_days_28d,
    COUNT(v.id) FILTER (WHERE v.section IN
      ('reference', 'editions', 'indicators', 'signals', 'register', 'library'))
                                                       AS reference_days_28d,
    COUNT(v.id) FILTER (WHERE v.section = 'prepare')  AS prepare_days_28d,
    COUNT(v.id) FILTER (WHERE v.section = 'account')  AS account_days_28d,
    COUNT(DISTINCT v.visited_on)                       AS active_days_28d,
    (SELECT COUNT(*) FROM prepare_generations g
      WHERE g.client_user_id = u.id
        AND g.event = 'exported'
        AND g.generated_at >= NOW() - INTERVAL '28 days') AS packs_exported_28d,
    (SELECT COUNT(*) FROM prepare_generations g
      WHERE g.client_user_id = u.id
        AND g.event = 'exported')                     AS packs_exported_total
  FROM client_users u
  JOIN client_accounts a ON a.id = u.account_id
  LEFT JOIN client_section_visits v
    ON v.client_user_id = u.id
   AND v.visited_on >= CURRENT_DATE - 27
  GROUP BY u.id, a.id;

COMMENT ON VIEW v_client_usage IS
  'Per Minute seat: days each section was opened in the last 28 days, packs exported, last seen. Counts only.';


-- ------------------------------------------------------------
-- v_client_brief_weekly — the go/no-go number
-- ------------------------------------------------------------
-- Per ISO week (Monday start, UTC) and edition: active seats, seats
-- that opened the Brief at least once that week, and the share.
--
--   SELECT * FROM v_client_brief_weekly
--    WHERE client_type = 'smsf' ORDER BY week DESC;
--
-- answers "are half of trustees opening the Brief weekly".
--
-- active_seats is today's count, not the count that week: seat
-- history is not kept. With a handful of accounts that is visible
-- by eye, and it errs low on the share when seats are added.
-- Weeks with no Brief opens still appear, with a share of zero.
-- ------------------------------------------------------------

CREATE VIEW v_client_brief_weekly WITH (security_invoker = true) AS
  WITH editions AS (
    SELECT a.client_type, COUNT(u.id) AS active_seats
      FROM client_accounts a
      JOIN client_users u ON u.account_id = a.id AND u.status = 'active'
     GROUP BY a.client_type
  ),
  weeks AS (
    SELECT generate_series(
             date_trunc('week', MIN(visited_on))::date,
             date_trunc('week', CURRENT_DATE)::date,
             INTERVAL '7 days'
           )::date AS week
      FROM client_section_visits
  ),
  opened AS (
    SELECT date_trunc('week', v.visited_on)::date AS week,
           a.client_type,
           COUNT(DISTINCT v.client_user_id) AS seats_opened_brief
      FROM client_section_visits v
      JOIN client_users u ON u.id = v.client_user_id AND u.status = 'active'
      JOIN client_accounts a ON a.id = v.account_id
     WHERE v.section = 'brief'
     GROUP BY 1, 2
  )
  SELECT
    w.week,
    e.client_type,
    e.active_seats,
    COALESCE(o.seats_opened_brief, 0) AS seats_opened_brief,
    ROUND(COALESCE(o.seats_opened_brief, 0)::numeric / NULLIF(e.active_seats, 0), 2)
                                      AS brief_share
  FROM weeks w
  CROSS JOIN editions e
  LEFT JOIN opened o ON o.week = w.week AND o.client_type = e.client_type;

COMMENT ON VIEW v_client_brief_weekly IS
  'Go/no-go: per ISO week and edition, active seats and the share that opened the Brief at least once. active_seats is the current count.';


-- ------------------------------------------------------------
-- Verification
-- ------------------------------------------------------------
-- As a subscriber session:
--   INSERT INTO client_section_visits (account_id, section)
--     VALUES (current_client_account_id(), 'brief');   -- succeeds
--   INSERT ... VALUES (current_client_account_id(), 'anything else');
--                                                      -- check_violation
--   SELECT count(*) FROM client_section_visits;        -- 0
--   SELECT count(*) FROM v_client_usage;               -- own row at most
--
-- As a team member:
--   SELECT * FROM v_client_usage ORDER BY last_seen_at DESC NULLS LAST;
--   SELECT * FROM audit_permissive_policies();          -- zero rows
