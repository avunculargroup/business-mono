-- ============================================================
-- NEWSLETTER STATS AND SUBSCRIBER CHANGES
-- Migration: 20261229090000_newsletter_stats
-- ============================================================
-- How each sent issue of The Treasury Block did, and who joined or left
-- the newsletter's list. The agents read both from Mailjet and save them
-- here; HQ only reads these tables, so a page view never calls Mailjet.
--
-- newsletter_issue_stats: one row per sent issue, refreshed by the
--   agents hourly for the first week after the send and daily for the
--   month after. Counts are Mailjet's message counts (each person once).
-- newsletter_subscriber_events: one row per join or leave on the
--   newsletter's list, from each subscriber's SubscribedAt and
--   UnsubscribedAt in Mailjet. A contact who leaves and rejoins keeps
--   every row. Team only: it holds subscribers' email addresses.
-- ============================================================

CREATE TABLE IF NOT EXISTS newsletter_issue_stats (
  run_id               UUID PRIMARY KEY REFERENCES newsletter_runs(id) ON DELETE CASCADE,
  mailjet_campaign_id  BIGINT,
  list_id              BIGINT,
  list_name            TEXT,
  sent_at              TIMESTAMPTZ,
  sent                 INT NOT NULL DEFAULT 0,
  delivered            INT NOT NULL DEFAULT 0,
  opened               INT NOT NULL DEFAULT 0,
  clicked              INT NOT NULL DEFAULT 0,
  bounced              INT NOT NULL DEFAULT 0,
  blocked              INT NOT NULL DEFAULT 0,
  spam                 INT NOT NULL DEFAULT 0,
  unsubscribed         INT NOT NULL DEFAULT 0,
  -- [{url, people, clicks}], most clicked first.
  links                JSONB NOT NULL DEFAULT '[]',
  -- Why the last read found no figures (no campaign yet, Mailjet error).
  read_error           TEXT,
  read_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE newsletter_issue_stats IS
  'How each sent newsletter issue did, read from Mailjet by the agents. HQ reads only.';

CREATE TABLE IF NOT EXISTS newsletter_subscriber_events (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id      BIGINT NOT NULL,
  list_name    TEXT,
  email        TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('joined', 'left')),
  occurred_at  TIMESTAMPTZ NOT NULL,
  recorded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (list_id, email, kind, occurred_at)
);

CREATE INDEX IF NOT EXISTS newsletter_subscriber_events_occurred_idx
  ON newsletter_subscriber_events (occurred_at DESC);

COMMENT ON TABLE newsletter_subscriber_events IS
  'Joins and leaves on the newsletter list, from Mailjet, saved by the agents. Holds email addresses: team only.';

ALTER TABLE newsletter_issue_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE newsletter_subscriber_events ENABLE ROW LEVEL SECURITY;

-- The team reads; only the agents (service role, which skips RLS) write.
DROP POLICY IF EXISTS "newsletter_issue_stats_team_select" ON newsletter_issue_stats;
CREATE POLICY "newsletter_issue_stats_team_select" ON newsletter_issue_stats
  FOR SELECT TO authenticated USING (public.is_team_member());

DROP POLICY IF EXISTS "newsletter_subscriber_events_team_select" ON newsletter_subscriber_events;
CREATE POLICY "newsletter_subscriber_events_team_select" ON newsletter_subscriber_events
  FOR SELECT TO authenticated USING (public.is_team_member());
