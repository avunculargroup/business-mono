-- Headlines in the Brief: dated editions of the day's third-party headlines.
--
-- The daily news curation routine overwrites routines.last_result on every run,
-- so no history of what it picked exists. The Brief needs its own dated
-- editions, or yesterday's headlines are unrecoverable and unauditable. What
-- reaches a subscriber is a snapshot copied in by the briefHeadlines workflow,
-- never a live read of the curation output.
--
-- Three tables. Editions and headlines are client-safe; reviews, the audit
-- trail of every candidate considered, are team-only and sit beside the
-- projection, not in it. A trigger refuses any headline whose item lacks an
-- approved publisher or a passing review in that edition, so application code
-- cannot skip the gate.
--
-- Spec: "Feature Spec — Headlines in The Brief (Minute)", Data model.
-- Both editions (Board and Trustee) see the same headlines: audience tagging
-- was deferred on 24 Dec 2026.

CREATE TABLE IF NOT EXISTS brief_headline_editions (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_date     DATE        NOT NULL UNIQUE,        -- Melbourne calendar date of the curation run
  status           TEXT        NOT NULL DEFAULT 'pending'
                               CHECK (status IN ('pending', 'published', 'empty', 'withdrawn')),
  window_start     TIMESTAMPTZ NOT NULL,               -- curation lookback start
  window_end       TIMESTAMPTZ NOT NULL,               -- curation run time; the as-at stamp
  published_at     TIMESTAMPTZ,
  workflow_run_id  TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- empty is a published edition with no eligible headline: a quiet news day,
  -- stated. withdrawn is a founder pulling a published edition; the row stays.
  CONSTRAINT brief_headline_editions_published_at CHECK (
    (status IN ('published', 'empty')) = (published_at IS NOT NULL)
    OR status = 'withdrawn'
  )
);

DROP TRIGGER IF EXISTS brief_headline_editions_updated_at ON brief_headline_editions;
CREATE TRIGGER brief_headline_editions_updated_at
  BEFORE UPDATE ON brief_headline_editions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Client-safe: every column is fine for a subscriber to select *. No rank
-- column: display order is derived from category and published_at, never the
-- editor's order (Minute shows no rankings).
CREATE TABLE IF NOT EXISTS brief_headlines (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id    UUID        NOT NULL REFERENCES brief_headline_editions(id) ON DELETE CASCADE,
  news_item_id  UUID        REFERENCES news_items(id) ON DELETE SET NULL,  -- the snapshot survives deletion
  title         TEXT        NOT NULL,   -- verbatim, cleaned of a trailing source suffix
  source_name   TEXT        NOT NULL,   -- the approved publisher's name
  source_url    TEXT        NOT NULL CHECK (source_url ~* '^https?://'),
  category      TEXT        NOT NULL CHECK (category IN ('regulatory', 'corporate', 'macro', 'international')),
  published_at  TIMESTAMPTZ,
  withdrawn_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (edition_id, news_item_id)
);

CREATE INDEX IF NOT EXISTS idx_brief_headlines_edition ON brief_headlines (edition_id) WHERE withdrawn_at IS NULL;

-- Team-only: one row per candidate the workflow considered, the dropped ones
-- included. dropped means ineligible before Lex ever saw it; withheld means
-- Lex returned a non-neutral class, or classification failed.
CREATE TABLE IF NOT EXISTS brief_headline_reviews (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id        UUID        NOT NULL REFERENCES brief_headline_editions(id) ON DELETE CASCADE,
  news_item_id      UUID        REFERENCES news_items(id) ON DELETE SET NULL,
  episode_id        UUID        REFERENCES podcast_episodes(id) ON DELETE SET NULL,
  origin            TEXT        NOT NULL CHECK (origin IN ('curated', 'top_up')),
  editor_position   INT,        -- the editor's order; audit only, never displayed
  eligibility       TEXT        NOT NULL CHECK (eligibility IN (
                                  'eligible', 'podcast', 'email_issue', 'unresolved_link', 'bad_title',
                                  'unvetted_publisher', 'ignored_publisher', 'archived', 'no_category')),
  compliance_class  TEXT        CHECK (compliance_class IS NULL OR compliance_class IN (
                                  'neutral', 'valuation_adjacent', 'advice_adjacent', 'solvency_adjacent')),
  compliance_notes  TEXT,
  verdict           TEXT        NOT NULL DEFAULT 'pending'
                                CHECK (verdict IN ('pending', 'neutral', 'withheld', 'reinstated', 'dropped')),
  decided_by        UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  decided_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Set at insert; ON DELETE SET NULL may later null the parent.
  CONSTRAINT brief_headline_reviews_one_parent CHECK (num_nonnulls(news_item_id, episode_id) <= 1)
);

CREATE INDEX IF NOT EXISTS idx_brief_headline_reviews_edition ON brief_headline_reviews (edition_id);
CREATE INDEX IF NOT EXISTS idx_brief_headline_reviews_item ON brief_headline_reviews (news_item_id);

-- A review row must name its parent when it is written.
CREATE OR REPLACE FUNCTION brief_headline_reviews_require_parent()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF num_nonnulls(NEW.news_item_id, NEW.episode_id) <> 1 THEN
    RAISE EXCEPTION 'brief_headline_reviews: a review names exactly one news item or episode';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS brief_headline_reviews_parent ON brief_headline_reviews;
CREATE TRIGGER brief_headline_reviews_parent
  BEFORE INSERT ON brief_headline_reviews
  FOR EACH ROW EXECUTE FUNCTION brief_headline_reviews_require_parent();

-- ------------------------------------------------------------
-- The gate
-- ------------------------------------------------------------

-- Insert only, so ON DELETE SET NULL can still null the parent later.
CREATE OR REPLACE FUNCTION brief_headlines_enforce_gate()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.news_item_id IS NULL THEN
    RAISE EXCEPTION 'brief_headlines: a new headline needs a news_items parent';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM news_items ni
    JOIN publishers p ON p.id = ni.publisher_id
    WHERE ni.id = NEW.news_item_id AND p.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'brief_headlines: % has no approved publisher', NEW.news_item_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM brief_headline_reviews r
    WHERE r.edition_id = NEW.edition_id
      AND r.news_item_id = NEW.news_item_id
      AND r.verdict IN ('neutral', 'reinstated')
  ) THEN
    RAISE EXCEPTION 'brief_headlines: % has no passing review in this edition', NEW.news_item_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS brief_headlines_gate ON brief_headlines;
CREATE TRIGGER brief_headlines_gate
  BEFORE INSERT ON brief_headlines
  FOR EACH ROW EXECUTE FUNCTION brief_headlines_enforce_gate();

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------

ALTER TABLE brief_headline_editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE brief_headlines         ENABLE ROW LEVEL SECURITY;
ALTER TABLE brief_headline_reviews  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "brief_headline_editions_team" ON brief_headline_editions;
CREATE POLICY "brief_headline_editions_team" ON brief_headline_editions
  FOR ALL USING (is_team_member());

DROP POLICY IF EXISTS "brief_headlines_team" ON brief_headlines;
CREATE POLICY "brief_headlines_team" ON brief_headlines
  FOR ALL USING (is_team_member());

DROP POLICY IF EXISTS "brief_headline_reviews_team" ON brief_headline_reviews;
CREATE POLICY "brief_headline_reviews_team" ON brief_headline_reviews
  FOR ALL USING (is_team_member());

-- Mirrors market_reports_client_read. A pending edition is invisible; a
-- withdrawn one too. No client policy on reviews, so a subscriber reads none.
DROP POLICY IF EXISTS "brief_headline_editions_client_read" ON brief_headline_editions;
CREATE POLICY "brief_headline_editions_client_read" ON brief_headline_editions
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND status IN ('published', 'empty')
  );

DROP POLICY IF EXISTS "brief_headlines_client_read" ON brief_headlines;
CREATE POLICY "brief_headlines_client_read" ON brief_headlines
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND withdrawn_at IS NULL
    AND EXISTS (
      SELECT 1 FROM brief_headline_editions e
      WHERE e.id = edition_id AND e.status = 'published'
    )
  );

-- ------------------------------------------------------------
-- The publisher vetting queue
-- ------------------------------------------------------------

-- Hosts with enough evidence to be worth a decision: 2 strong items or 5
-- items in 30 days. The long tail never needs one. Created here because it
-- counts Brief drops.
CREATE OR REPLACE VIEW v_publisher_queue WITH (security_invoker = true) AS
  SELECT
    ni.url_host                                                         AS host,
    count(*)                                                            AS items_30d,
    count(*) FILTER (WHERE ni.relevance_score >= 0.7)                   AS strong_30d,
    max(ni.fetched_at)                                                  AS last_seen,
    (array_agg(ni.id ORDER BY ni.relevance_score DESC NULLS LAST))[1:3] AS sample_item_ids,
    array_agg(DISTINCT ni.category::text)                               AS categories,
    (SELECT count(*) FROM brief_headline_reviews r
       JOIN news_items x ON x.id = r.news_item_id
      WHERE x.url_host = ni.url_host AND r.eligibility = 'unvetted_publisher') AS brief_drops
  FROM news_items ni
  WHERE ni.publisher_id IS NULL
    AND ni.url_host IS NOT NULL
    AND ni.fetched_at > now() - interval '30 days'
  GROUP BY ni.url_host
  HAVING count(*) FILTER (WHERE ni.relevance_score >= 0.7) >= 2 OR count(*) >= 5
  ORDER BY strong_30d DESC, items_30d DESC;
