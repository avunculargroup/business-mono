-- Approving a site in HQ timed out on 26 Dec 2026 (statement timeout, 8s).
--
-- backfill_host_publisher rewrote every news_items row from the site in the
-- last 90 days, twice: once for publisher_id and again for source_name.
-- publisher_id is indexed, so each rewrite also inserts into the HNSW
-- embedding index, and with a cold cache that ran past the request's 8 second
-- limit. The approve call failed and nothing was saved.
--
-- Now the backfill is one UPDATE that sets both columns, takes the newest rows
-- first and stops at p_limit. HQ runs it again in batches until the site is
-- caught up, so each call stays well inside the limit. Reinstating a story
-- attributes that story's own item first, so "Approve site" never depends on
-- how far the backfill got.

DROP FUNCTION IF EXISTS backfill_host_publisher(TEXT);

CREATE OR REPLACE FUNCTION backfill_host_publisher(p_host TEXT, p_limit INT DEFAULT 25)
RETURNS INT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count INT;
BEGIN
  WITH batch AS (
    SELECT ni.id, news_item_publisher(ni.source_id, ni.url, ni.canonical_url) AS publisher_id
    FROM news_items ni
    WHERE ni.publisher_id IS NULL
      AND ni.fetched_at > now() - interval '90 days'
      AND (ni.url_host = p_host OR ni.url_host LIKE '%.' || p_host)
    ORDER BY ni.fetched_at DESC
    LIMIT greatest(coalesce(p_limit, 25), 1)
  ),
  attributed AS (
    UPDATE news_items ni
    SET publisher_id = b.publisher_id,
        source_name  = coalesce(p.name, ni.source_name)
    FROM batch b
    LEFT JOIN publishers p ON p.id = b.publisher_id AND p.status = 'approved'
    WHERE ni.id = b.id
      AND b.publisher_id IS NOT NULL
    RETURNING ni.id
  )
  SELECT count(*) INTO v_count FROM attributed;

  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION backfill_host_publisher(TEXT, INT) FROM anon, PUBLIC;

-- The approve, map and ignore functions call backfill_host_publisher(p_host),
-- which now takes the first batch only. Their bodies are unchanged.

-- Reinstate: attribute this story's own item before the gate check, so the
-- story goes in even if the site's backfill hasn't reached it.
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

  UPDATE news_items ni
  SET publisher_id = x.publisher_id,
      source_name  = coalesce(p.name, ni.source_name)
  FROM (
    SELECT n.id, news_item_publisher(n.source_id, n.url, n.canonical_url) AS publisher_id
    FROM news_items n
    WHERE n.id = r.news_item_id AND n.publisher_id IS NULL
  ) x
  LEFT JOIN publishers p ON p.id = x.publisher_id AND p.status = 'approved'
  WHERE ni.id = x.id AND x.publisher_id IS NOT NULL;

  IF NOT EXISTS (
    SELECT 1 FROM news_items ni JOIN publishers p ON p.id = ni.publisher_id
    WHERE ni.id = r.news_item_id AND p.status = 'approved'
  ) THEN
    RAISE EXCEPTION 'reinstate_brief_headline: approve the site first, or keep this story on its own';
  END IF;

  UPDATE brief_headline_reviews
  SET verdict = 'reinstated', decided_by = auth.uid(), decided_at = now()
  WHERE id = p_review_id;

  SELECT e.status INTO v_status FROM brief_headline_editions e WHERE e.id = r.edition_id FOR UPDATE;
  IF v_status IN ('published', 'empty') THEN
    PERFORM insert_brief_headline(p_review_id);
    IF v_status = 'empty' THEN
      UPDATE brief_headline_editions SET status = 'published' WHERE id = r.edition_id;
      v_status := 'published';
    END IF;
  END IF;

  RETURN v_status;
END;
$$;
