-- The quote of the day in the Brief: at most one line a named person said,
-- copied word for word from one of the day's published stories.
--
-- Same shape as the headlines. Candidates are the team-only audit trail of
-- every line Lex judged; brief_quotes is the client-safe snapshot, written at
-- publish. A trigger refuses a quote that is not the edition's chosen
-- candidate, word for word, from a story whose headline is live in that
-- edition, so application code cannot skip the gate. A day with no chosen
-- candidate has no row, and the Brief shows nothing in its place.

CREATE TABLE IF NOT EXISTS brief_quote_candidates (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id        UUID        NOT NULL REFERENCES brief_headline_editions(id) ON DELETE CASCADE,
  news_item_id      UUID        REFERENCES news_items(id) ON DELETE SET NULL,
  quote_text        TEXT        NOT NULL CHECK (char_length(quote_text) BETWEEN 20 AND 400),
  speaker_name      TEXT,       -- as the article names them; null when Lex found no named person
  speaker_role      TEXT,
  compliance_class  TEXT        CHECK (compliance_class IS NULL OR compliance_class IN (
                                  'neutral', 'valuation_adjacent', 'advice_adjacent', 'solvency_adjacent')),
  notes             TEXT,
  -- chosen: the one shown. passed: passed every check, not picked. withheld:
  -- Lex read it as other than neutral. set_aside: no named person, needs the
  -- article around it, or not judged. dropped: a founder took it out.
  verdict           TEXT        NOT NULL
                                CHECK (verdict IN ('chosen', 'passed', 'withheld', 'set_aside', 'dropped')),
  decided_by        UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  decided_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT brief_quote_candidates_chosen_named CHECK (verdict <> 'chosen' OR speaker_name IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_brief_quote_candidates_edition ON brief_quote_candidates (edition_id);
CREATE UNIQUE INDEX IF NOT EXISTS uniq_brief_quote_candidates_chosen
  ON brief_quote_candidates (edition_id) WHERE verdict = 'chosen';

-- Client-safe: every column is fine for a subscriber to select *. The source,
-- link and date come from the headline it hangs off.
CREATE TABLE IF NOT EXISTS brief_quotes (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id    UUID        NOT NULL UNIQUE REFERENCES brief_headline_editions(id) ON DELETE CASCADE,
  headline_id   UUID        NOT NULL REFERENCES brief_headlines(id) ON DELETE CASCADE,
  candidate_id  UUID        REFERENCES brief_quote_candidates(id) ON DELETE SET NULL,
  quote_text    TEXT        NOT NULL,
  speaker_name  TEXT        NOT NULL,
  speaker_role  TEXT,
  withdrawn_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------
-- The gate
-- ------------------------------------------------------------

CREATE OR REPLACE FUNCTION brief_quotes_enforce_gate()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM brief_quote_candidates c
    JOIN brief_headlines h ON h.id = NEW.headline_id
    WHERE c.id = NEW.candidate_id
      AND c.edition_id = NEW.edition_id
      AND c.verdict = 'chosen'
      AND c.quote_text = NEW.quote_text
      AND c.speaker_name = NEW.speaker_name
      AND h.edition_id = NEW.edition_id
      AND h.news_item_id = c.news_item_id
      AND h.withdrawn_at IS NULL
  ) THEN
    RAISE EXCEPTION 'brief_quotes: a quote needs the edition''s chosen candidate, word for word, from a live headline';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS brief_quotes_gate ON brief_quotes;
CREATE TRIGGER brief_quotes_gate
  BEFORE INSERT ON brief_quotes
  FOR EACH ROW EXECUTE FUNCTION brief_quotes_enforce_gate();

-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------

ALTER TABLE brief_quote_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE brief_quotes           ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "brief_quote_candidates_team" ON brief_quote_candidates;
CREATE POLICY "brief_quote_candidates_team" ON brief_quote_candidates
  FOR ALL USING (is_team_member());

DROP POLICY IF EXISTS "brief_quotes_team" ON brief_quotes;
CREATE POLICY "brief_quotes_team" ON brief_quotes
  FOR ALL USING (is_team_member());

-- A subscriber reads a quote only while its edition is published and the
-- headline it came from is live: withdrawing that headline takes the quote
-- with it. No client policy on candidates.
DROP POLICY IF EXISTS "brief_quotes_client_read" ON brief_quotes;
CREATE POLICY "brief_quotes_client_read" ON brief_quotes
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND withdrawn_at IS NULL
    AND EXISTS (
      SELECT 1 FROM brief_headline_editions e
      WHERE e.id = edition_id AND e.status = 'published'
    )
    AND EXISTS (
      SELECT 1 FROM brief_headlines h
      WHERE h.id = headline_id AND h.withdrawn_at IS NULL
    )
  );

-- ------------------------------------------------------------
-- Writes
-- ------------------------------------------------------------

-- Copies the edition's chosen candidate into brief_quotes, against the live
-- headline of the same story. Nothing when none was chosen, or its headline
-- did not go out.
CREATE OR REPLACE FUNCTION insert_brief_quote(p_edition_id UUID)
RETURNS INT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count INT;
BEGIN
  INSERT INTO brief_quotes (edition_id, headline_id, candidate_id, quote_text, speaker_name, speaker_role)
  SELECT c.edition_id, h.id, c.id, c.quote_text, c.speaker_name, c.speaker_role
  FROM brief_quote_candidates c
  JOIN brief_headlines h
    ON h.edition_id = c.edition_id AND h.news_item_id = c.news_item_id AND h.withdrawn_at IS NULL
  WHERE c.edition_id = p_edition_id AND c.verdict = 'chosen'
  LIMIT 1
  ON CONFLICT (edition_id) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- Publishing now copies the quote too, after the headlines it hangs off. The
-- rest is unchanged from 20261224070000_brief_headline_actions.sql.
CREATE OR REPLACE FUNCTION publish_brief_headline_edition(p_edition_id UUID)
RETURNS TABLE (status TEXT, headlines INT)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status TEXT;
  v_count INT := 0;
  v_review RECORD;
BEGIN
  SELECT e.status INTO v_status FROM brief_headline_editions e WHERE e.id = p_edition_id FOR UPDATE;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'publish_brief_headline_edition: no edition %', p_edition_id;
  END IF;
  IF v_status <> 'pending' THEN
    -- Already decided: report it as it stands, change nothing.
    RETURN QUERY
      SELECT v_status, (SELECT count(*)::INT FROM brief_headlines h WHERE h.edition_id = p_edition_id AND h.withdrawn_at IS NULL);
    RETURN;
  END IF;

  -- Only reviews the gate will take: an approved publisher, or a story a
  -- founder kept on its own. One that is neither stays out of the edition.
  FOR v_review IN
    SELECT r.id
    FROM brief_headline_reviews r
    JOIN news_items ni ON ni.id = r.news_item_id
    LEFT JOIN publishers p ON p.id = ni.publisher_id
    WHERE r.edition_id = p_edition_id
      AND r.verdict IN ('neutral', 'reinstated')
      AND (p.status = 'approved' OR (r.verdict = 'reinstated' AND r.story_vetted_at IS NOT NULL))
  LOOP
    v_count := v_count + insert_brief_headline(v_review.id);
  END LOOP;

  IF v_count > 0 THEN
    PERFORM insert_brief_quote(p_edition_id);
  END IF;

  UPDATE brief_headline_editions e
  SET status = CASE WHEN v_count > 0 THEN 'published' ELSE 'empty' END,
      published_at = now()
  WHERE e.id = p_edition_id;

  RETURN QUERY SELECT CASE WHEN v_count > 0 THEN 'published' ELSE 'empty' END, v_count;
END;
$$;

-- Take the quote out: before publishing, so it never goes out; after, so
-- subscribers stop seeing it. The candidate stays, marked dropped.
CREATE OR REPLACE FUNCTION drop_brief_quote(p_edition_id UUID)
RETURNS INT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count INT;
BEGIN
  UPDATE brief_quote_candidates
  SET verdict = 'dropped', decided_by = auth.uid(), decided_at = now()
  WHERE edition_id = p_edition_id AND verdict = 'chosen';
  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE brief_quotes
  SET withdrawn_at = now()
  WHERE edition_id = p_edition_id AND withdrawn_at IS NULL;

  RETURN v_count;
END;
$$;

-- Invoker functions: RLS already refuses anyone who isn't a team member.
-- Revoking anon keeps them off the public key entirely.
REVOKE EXECUTE ON FUNCTION insert_brief_quote(UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION drop_brief_quote(UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION publish_brief_headline_edition(UUID) FROM anon, PUBLIC;
