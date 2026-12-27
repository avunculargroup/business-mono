-- ============================================================
-- QUOTE OF THE DAY IN THE BRIEF — acceptance
--
-- Run against a database with 20261227220000_brief_quote_of_the_day.sql
-- applied:
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/brief_quote_acceptance.sql
--
-- One transaction, rolled back at the end: the fixture editions are dated in
-- 1999 and never reach a subscriber. Every assertion RAISEs on failure, so a
-- clean run ending in the final NOTICE is the pass condition.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_pub      UUID;
  v_a        UUID;
  v_b        UUID;
  v_edition  UUID;
  v_quiet    UUID;
  v_chosen   UUID;
  v_n        INT;
  v_failed   BOOLEAN;
BEGIN
  INSERT INTO publishers (name, status) VALUES ('Acceptance Wire', 'approved') RETURNING id INTO v_pub;
  INSERT INTO news_items (title, url, source_name, category, publisher_id)
  VALUES ('Acceptance: quoted story', 'https://acceptance-quote.invalid/a', 'Acceptance Wire', 'corporate', v_pub)
  RETURNING id INTO v_a;
  INSERT INTO news_items (title, url, source_name, category, publisher_id)
  VALUES ('Acceptance: other story', 'https://acceptance-quote.invalid/b', 'Acceptance Wire', 'macro', v_pub)
  RETURNING id INTO v_b;

  INSERT INTO brief_headline_editions (edition_date, window_start, window_end)
  VALUES ('1999-12-31', '1999-12-30T19:20:00Z', '1999-12-31T19:20:00Z')
  RETURNING id INTO v_edition;
  INSERT INTO brief_headline_reviews (edition_id, news_item_id, origin, eligibility, compliance_class, verdict, title)
  VALUES (v_edition, v_a, 'curated', 'eligible', 'neutral', 'neutral', 'Acceptance: quoted story'),
         (v_edition, v_b, 'curated', 'eligible', 'neutral', 'neutral', 'Acceptance: other story');

  INSERT INTO brief_quote_candidates (edition_id, news_item_id, quote_text, speaker_name, speaker_role, compliance_class, verdict)
  VALUES (v_edition, v_a, 'Our board asked who holds the keys before it asked anything else.', 'Jane Citizen', 'CFO', 'neutral', 'chosen')
  RETURNING id INTO v_chosen;
  INSERT INTO brief_quote_candidates (edition_id, news_item_id, quote_text, speaker_name, compliance_class, verdict)
  VALUES (v_edition, v_b, 'A second line that passed every check but was not picked.', 'John Citizen', 'neutral', 'passed');

  -- One chosen line an edition
  BEGIN
    INSERT INTO brief_quote_candidates (edition_id, news_item_id, quote_text, speaker_name, compliance_class, verdict)
    VALUES (v_edition, v_b, 'A second chosen line must be refused by the unique index.', 'John Citizen', 'neutral', 'chosen');
    v_failed := false;
  EXCEPTION WHEN unique_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'an edition took two chosen quotes'; END IF;

  -- A chosen line needs a named speaker
  BEGIN
    INSERT INTO brief_quote_candidates (edition_id, news_item_id, quote_text, compliance_class, verdict)
    VALUES (v_edition, v_b, 'Nobody is named for this line, so it cannot be chosen.', 'neutral', 'chosen');
    v_failed := false;
  EXCEPTION WHEN check_violation THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'a chosen quote was stored with no speaker'; END IF;

  -- Publishing copies the chosen line, word for word, against its headline
  PERFORM publish_brief_headline_edition(v_edition);
  SELECT count(*) INTO v_n
  FROM brief_quotes q JOIN brief_headlines h ON h.id = q.headline_id
  WHERE q.edition_id = v_edition AND h.news_item_id = v_a
    AND q.quote_text = 'Our board asked who holds the keys before it asked anything else.'
    AND q.speaker_name = 'Jane Citizen' AND q.withdrawn_at IS NULL;
  IF v_n <> 1 THEN RAISE EXCEPTION 'publishing should copy the chosen quote once (got %)', v_n; END IF;

  -- The gate refuses words that differ from the chosen candidate's
  BEGIN
    INSERT INTO brief_quotes (edition_id, headline_id, candidate_id, quote_text, speaker_name)
    SELECT v_edition, h.id, v_chosen, 'Our board asked who holds the keys.', 'Jane Citizen'
    FROM brief_headlines h WHERE h.edition_id = v_edition AND h.news_item_id = v_a;
    v_failed := false;
  EXCEPTION WHEN raise_exception THEN
    v_failed := true;
  END;
  IF NOT v_failed THEN RAISE EXCEPTION 'the gate let through a reworded quote'; END IF;

  -- Dropping takes it off the live edition and keeps the record
  PERFORM drop_brief_quote(v_edition);
  IF NOT EXISTS (SELECT 1 FROM brief_quotes WHERE edition_id = v_edition AND withdrawn_at IS NOT NULL) THEN
    RAISE EXCEPTION 'dropping should withdraw the live quote';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM brief_quote_candidates WHERE id = v_chosen AND verdict = 'dropped') THEN
    RAISE EXCEPTION 'dropping should mark the candidate dropped';
  END IF;

  -- A quote whose story did not go out is not published
  INSERT INTO brief_headline_editions (edition_date, window_start, window_end)
  VALUES ('1999-12-30', '1999-12-29T19:20:00Z', '1999-12-30T19:20:00Z')
  RETURNING id INTO v_quiet;
  INSERT INTO brief_headline_reviews (edition_id, news_item_id, origin, eligibility, compliance_class, verdict, title)
  VALUES (v_quiet, v_a, 'curated', 'eligible', 'neutral', 'neutral', 'Acceptance: quoted story'),
         (v_quiet, v_b, 'curated', 'eligible', 'valuation_adjacent', 'withheld', 'Acceptance: other story');
  INSERT INTO brief_quote_candidates (edition_id, news_item_id, quote_text, speaker_name, compliance_class, verdict)
  VALUES (v_quiet, v_b, 'A line from a story Lex held back should never be shown.', 'John Citizen', 'neutral', 'chosen');
  PERFORM publish_brief_headline_edition(v_quiet);
  IF EXISTS (SELECT 1 FROM brief_quotes WHERE edition_id = v_quiet) THEN
    RAISE EXCEPTION 'a quote went out from a story whose headline did not';
  END IF;

  -- Dropping before publishing means it never goes out
  INSERT INTO brief_headline_editions (edition_date, window_start, window_end)
  VALUES ('1999-12-29', '1999-12-28T19:20:00Z', '1999-12-29T19:20:00Z')
  RETURNING id INTO v_quiet;
  INSERT INTO brief_headline_reviews (edition_id, news_item_id, origin, eligibility, compliance_class, verdict, title)
  VALUES (v_quiet, v_a, 'curated', 'eligible', 'neutral', 'neutral', 'Acceptance: quoted story');
  INSERT INTO brief_quote_candidates (edition_id, news_item_id, quote_text, speaker_name, compliance_class, verdict)
  VALUES (v_quiet, v_a, 'Our board asked who holds the keys before it asked anything else.', 'Jane Citizen', 'neutral', 'chosen');
  PERFORM drop_brief_quote(v_quiet);
  PERFORM publish_brief_headline_edition(v_quiet);
  IF EXISTS (SELECT 1 FROM brief_quotes WHERE edition_id = v_quiet) THEN
    RAISE EXCEPTION 'a quote dropped before publishing went out';
  END IF;

  RAISE NOTICE 'brief quote acceptance: all checks passed';
END;
$$;

ROLLBACK;
