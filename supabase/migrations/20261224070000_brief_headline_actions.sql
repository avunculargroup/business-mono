-- Headlines in the Brief, part 2: the writes, each one transaction.
--
-- Publishing an edition, reinstating a withheld headline and vetting a
-- publisher each touch several rows. Doing them in SQL means a half-applied
-- decision can't exist, and the agents (service role) and HQ (a founder's
-- session) share one implementation. Every function is SECURITY INVOKER: a
-- founder runs it under their own RLS (is_team_member()), the agents under the
-- service role. None is reachable by a subscriber, whose session has no write
-- policy on any of these tables.
--
-- Spec: "Feature Spec — Headlines in The Brief (Minute)", Pipeline and
-- Publisher vetting.

-- The candidate's title as the workflow cleaned it, so publishing copies the
-- reviewed words and not whatever the item says later.
ALTER TABLE brief_headline_reviews ADD COLUMN IF NOT EXISTS title TEXT;

-- Whether the linked page is behind a paywall, copied from news_items.paywalled
-- at publish (set at ingest from the page or the paywalled sites list). Minute
-- marks these "Paywall" beside the publisher, as the team digest does, so a
-- subscriber knows before they tap.
ALTER TABLE brief_headlines ADD COLUMN IF NOT EXISTS paywalled BOOLEAN NOT NULL DEFAULT false;

-- ------------------------------------------------------------
-- Publishing
-- ------------------------------------------------------------

-- Copies every neutral or reinstated review into brief_headlines and marks the
-- edition published, or empty if none passed. The gate trigger checks each
-- row again. Only a pending edition publishes: one already seen by
-- subscribers is never replaced.
CREATE OR REPLACE FUNCTION publish_brief_headline_edition(p_edition_id UUID)
RETURNS TABLE (status TEXT, headlines INT)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_status TEXT;
  v_count  INT;
BEGIN
  SELECT e.status INTO v_status FROM brief_headline_editions e WHERE e.id = p_edition_id FOR UPDATE;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'publish_brief_headline_edition: no edition %', p_edition_id;
  END IF;
  IF v_status <> 'pending' THEN
    RETURN QUERY SELECT v_status, (SELECT count(*)::int FROM brief_headlines h WHERE h.edition_id = p_edition_id);
    RETURN;
  END IF;

  INSERT INTO brief_headlines (edition_id, news_item_id, title, source_name, source_url, category, published_at, paywalled)
  SELECT
    r.edition_id,
    r.news_item_id,
    coalesce(nullif(btrim(r.title), ''), ni.title),
    p.name,
    coalesce(ni.canonical_url, ni.url),
    ni.category::text,
    ni.published_at,
    coalesce(ni.paywalled, false)
  FROM brief_headline_reviews r
  JOIN news_items ni ON ni.id = r.news_item_id
  JOIN publishers p ON p.id = ni.publisher_id
  WHERE r.edition_id = p_edition_id
    AND r.verdict IN ('neutral', 'reinstated')
  ON CONFLICT (edition_id, news_item_id) DO NOTHING;

  GET DIAGNOSTICS v_count = ROW_COUNT;

  UPDATE brief_headline_editions e
  SET status = CASE WHEN v_count > 0 THEN 'published' ELSE 'empty' END,
      published_at = now()
  WHERE e.id = p_edition_id;

  RETURN QUERY SELECT CASE WHEN v_count > 0 THEN 'published' ELSE 'empty' END, v_count;
END;
$$;

-- A founder reinstates a headline Lex withheld. On a pending edition it waits
-- for the edition to publish; on a published one it goes in now. An empty
-- edition becomes published when its first headline is reinstated.
CREATE OR REPLACE FUNCTION reinstate_brief_headline(p_review_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  r brief_headline_reviews%ROWTYPE;
  v_status TEXT;
BEGIN
  SELECT * INTO r FROM brief_headline_reviews WHERE id = p_review_id FOR UPDATE;
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'reinstate_brief_headline: no review %', p_review_id;
  END IF;
  IF r.verdict <> 'withheld' THEN
    RAISE EXCEPTION 'reinstate_brief_headline: only a withheld headline can be reinstated (this one is %)', r.verdict;
  END IF;

  UPDATE brief_headline_reviews
  SET verdict = 'reinstated', decided_by = auth.uid(), decided_at = now()
  WHERE id = p_review_id;

  SELECT status INTO v_status FROM brief_headline_editions WHERE id = r.edition_id FOR UPDATE;
  IF v_status IN ('published', 'empty') THEN
    INSERT INTO brief_headlines (edition_id, news_item_id, title, source_name, source_url, category, published_at, paywalled)
    SELECT r.edition_id, ni.id, coalesce(nullif(btrim(r.title), ''), ni.title), p.name,
           coalesce(ni.canonical_url, ni.url), ni.category::text, ni.published_at, coalesce(ni.paywalled, false)
    FROM news_items ni JOIN publishers p ON p.id = ni.publisher_id
    WHERE ni.id = r.news_item_id
    ON CONFLICT (edition_id, news_item_id) DO NOTHING;

    IF v_status = 'empty' THEN
      UPDATE brief_headline_editions SET status = 'published' WHERE id = r.edition_id;
      v_status := 'published';
    END IF;
  END IF;

  RETURN v_status;
END;
$$;

-- ------------------------------------------------------------
-- Publisher vetting
-- ------------------------------------------------------------

-- Attributes the last 90 days of a host's unattributed items (and its
-- subdomains', one level down) to whatever publisher_domains now says, and
-- names them for an approved publisher. Returns how many items it attributed.
CREATE OR REPLACE FUNCTION backfill_host_publisher(p_host TEXT)
RETURNS INT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count INT;
BEGIN
  WITH attributed AS (
    UPDATE news_items ni
    SET publisher_id = news_item_publisher(ni.source_id, ni.url, ni.canonical_url)
    WHERE ni.publisher_id IS NULL
      AND ni.fetched_at > now() - interval '90 days'
      AND (ni.url_host = p_host OR ni.url_host LIKE '%.' || p_host)
    RETURNING ni.id, ni.publisher_id
  )
  SELECT count(*) INTO v_count FROM attributed WHERE publisher_id IS NOT NULL;

  UPDATE news_items ni
  SET source_name = p.name
  FROM publishers p
  WHERE p.id = ni.publisher_id
    AND p.status = 'approved'
    AND ni.fetched_at > now() - interval '90 days'
    AND (ni.url_host = p_host OR ni.url_host LIKE '%.' || p_host)
    AND ni.source_name IS DISTINCT FROM p.name;

  RETURN v_count;
END;
$$;

-- A host that already belongs to a publisher is a conflict that names the
-- owner. Nothing is overwritten.
CREATE OR REPLACE FUNCTION assert_host_unclaimed(p_host TEXT)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_owner TEXT;
BEGIN
  SELECT p.name INTO v_owner
  FROM publisher_domains d JOIN publishers p ON p.id = d.publisher_id
  WHERE d.host = p_host;
  IF v_owner IS NOT NULL THEN
    RAISE EXCEPTION 'host_claimed: % already belongs to %', p_host, v_owner USING ERRCODE = '23505';
  END IF;
END;
$$;

-- Approve: a new approved publisher for this host.
CREATE OR REPLACE FUNCTION approve_publisher_host(p_host TEXT, p_name TEXT, p_redistribution TEXT DEFAULT 'internal_only')
RETURNS TABLE (publisher_id UUID, attributed INT)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  PERFORM assert_host_unclaimed(p_host);
  INSERT INTO publishers (name, status, redistribution_default, decided_by, decided_at)
  VALUES (btrim(p_name), 'approved', p_redistribution, auth.uid(), now())
  RETURNING id INTO v_id;
  INSERT INTO publisher_domains (host, publisher_id) VALUES (p_host, v_id);
  RETURN QUERY SELECT v_id, backfill_host_publisher(p_host);
END;
$$;

-- Same as: this host belongs to a publisher that already exists
-- (au.investing.com → Investing.com).
CREATE OR REPLACE FUNCTION map_host_to_publisher(p_host TEXT, p_publisher_id UUID)
RETURNS TABLE (publisher_id UUID, attributed INT)
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM assert_host_unclaimed(p_host);
  INSERT INTO publisher_domains (host, publisher_id) VALUES (p_host, p_publisher_id);
  RETURN QUERY SELECT p_publisher_id, backfill_host_publisher(p_host);
END;
$$;

-- Ignore: a publisher that is never eligible for the Brief. Its items stay in
-- the internal feed.
CREATE OR REPLACE FUNCTION ignore_publisher_host(p_host TEXT, p_name TEXT, p_reason TEXT)
RETURNS TABLE (publisher_id UUID, attributed INT)
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  PERFORM assert_host_unclaimed(p_host);
  INSERT INTO publishers (name, status, ignore_reason, decided_by, decided_at)
  VALUES (btrim(p_name), 'ignored', p_reason, auth.uid(), now())
  RETURNING id INTO v_id;
  INSERT INTO publisher_domains (host, publisher_id) VALUES (p_host, v_id);
  RETURN QUERY SELECT v_id, backfill_host_publisher(p_host);
END;
$$;

-- Supabase grants EXECUTE on new public functions to anon and authenticated.
-- These are invoker functions, so RLS already refuses anyone who isn't a team
-- member; revoking anon as well keeps them off the public key entirely.
REVOKE EXECUTE ON FUNCTION publish_brief_headline_edition(UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION reinstate_brief_headline(UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION backfill_host_publisher(TEXT) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION assert_host_unclaimed(TEXT) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION approve_publisher_host(TEXT, TEXT, TEXT) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION map_host_to_publisher(TEXT, UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION ignore_publisher_host(TEXT, TEXT, TEXT) FROM anon, PUBLIC;

-- ------------------------------------------------------------
-- Turn it on, in review mode
-- ------------------------------------------------------------

-- The curation routine starts the day's edition once this is set. Review mode
-- holds every edition in HQ (/news/daily) for a founder to publish; switch it
-- off in /routines once the first fortnight looks right. Left alone if a
-- founder has already set it.
UPDATE routines
SET action_config = coalesce(action_config, '{}'::jsonb) || jsonb_build_object(
      'brief_headlines',
      jsonb_build_object('enabled', true, 'review_mode', true, 'min_items', 3, 'max_items', 6)
    )
WHERE action_type = 'news_curation'
  AND NOT (coalesce(action_config, '{}'::jsonb) ? 'brief_headlines');
