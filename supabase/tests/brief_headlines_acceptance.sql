-- ============================================================
-- HEADLINES IN THE BRIEF — session 1 acceptance criteria
-- Spec: "Feature Spec — Headlines in The Brief (Minute)" → Build sequence, Session 1
--
-- Run against a database with 20261224060000_publishers.sql and
-- 20261224060100_brief_headlines.sql applied:
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/brief_headlines_acceptance.sql
--
-- One transaction, rolled back at the end: the fixture edition is dated
-- 1999-12-31 and never reaches a subscriber. Every assertion RAISEs on
-- failure, so a clean run ending in the final NOTICE is the pass condition.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_block    UUID;
  v_unvetted UUID;
  v_edition  UUID;
  v_n        INT;
BEGIN
  -- Hosts
  IF url_host('email://the-block/abc') IS NOT NULL THEN
    RAISE EXCEPTION 'url_host of a synthetic email:// URL must be NULL';
  END IF;
  IF url_host('https://WWW.Example.com:443/x?y=1') <> 'example.com' THEN
    RAISE EXCEPTION 'url_host must lower-case and drop www and the port';
  END IF;

  -- Seed: The Block is one publisher with two sources
  SELECT count(*) INTO v_n
  FROM news_sources s JOIN publishers p ON p.id = s.publisher_id
  WHERE p.name = 'The Block';
  IF v_n < 2 THEN
    RAISE EXCEPTION 'The Block should be one publisher over its RSS and email sources (got % sources)', v_n;
  END IF;

  -- No synthetic slug in the vetting queue
  IF EXISTS (SELECT 1 FROM v_publisher_queue WHERE host LIKE '%email%' AND host NOT LIKE '%.%') THEN
    RAISE EXCEPTION 'a synthetic email slug reached v_publisher_queue';
  END IF;

  -- A fixture approved publisher and an unvetted host
  INSERT INTO news_items (title, url, source_name, category)
  VALUES ('Acceptance: unvetted', 'https://acceptance-unvetted.invalid/x', 'acceptance-unvetted.invalid', 'macro')
  RETURNING id INTO v_unvetted;

  SELECT ni.id INTO v_block
  FROM news_items ni JOIN publishers p ON p.id = ni.publisher_id
  WHERE p.status = 'approved'
  ORDER BY ni.fetched_at DESC LIMIT 1;
  IF v_block IS NULL THEN
    RAISE EXCEPTION 'no news item has an approved publisher after the backfill';
  END IF;

  INSERT INTO brief_headline_editions (edition_date, window_start, window_end)
  VALUES ('1999-12-31', '1999-12-30T19:20:00Z', '1999-12-31T19:20:00Z')
  RETURNING id INTO v_edition;

  -- Gate: no approved publisher
  BEGIN
    INSERT INTO brief_headlines (edition_id, news_item_id, title, source_name, source_url, category)
    VALUES (v_edition, v_unvetted, 't', 's', 'https://x.invalid/', 'macro');
    RAISE EXCEPTION 'GATE_NOT_HELD: unvetted publisher';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'GATE_NOT_HELD%' THEN RAISE; END IF;
  END;

  -- Gate: no review
  BEGIN
    INSERT INTO brief_headlines (edition_id, news_item_id, title, source_name, source_url, category)
    VALUES (v_edition, v_block, 't', 's', 'https://x.invalid/', 'macro');
    RAISE EXCEPTION 'GATE_NOT_HELD: no review';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'GATE_NOT_HELD%' THEN RAISE; END IF;
  END;

  -- Gate: a withheld review
  INSERT INTO brief_headline_reviews (edition_id, news_item_id, origin, eligibility, verdict)
  VALUES (v_edition, v_block, 'curated', 'eligible', 'withheld');
  BEGIN
    INSERT INTO brief_headlines (edition_id, news_item_id, title, source_name, source_url, category)
    VALUES (v_edition, v_block, 't', 's', 'https://x.invalid/', 'macro');
    RAISE EXCEPTION 'GATE_NOT_HELD: withheld review';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'GATE_NOT_HELD%' THEN RAISE; END IF;
  END;

  -- Passes once the review is neutral
  UPDATE brief_headline_reviews SET verdict = 'neutral' WHERE edition_id = v_edition AND news_item_id = v_block;
  INSERT INTO brief_headlines (edition_id, news_item_id, title, source_name, source_url, category)
  VALUES (v_edition, v_block, 't', 's', 'https://x.invalid/', 'macro');

  RAISE NOTICE 'brief headlines acceptance: hosts, seed, queue and gate all hold';
END;
$$;

-- RLS for a subscriber session is checked from the client app's own session,
-- since a psql superuser bypasses it: a signed-in subscriber reads zero rows
-- from brief_headline_reviews, publishers and publisher_domains, and nothing
-- from a pending edition.

ROLLBACK;
