-- vector_search_news: judge an undated item by when it was saved.
--
-- The date window let every item with no published_at through, whatever its
-- age: about 1,700 rows. A "past week" newsletter on 25 Dec 2026 cited pages
-- saved in July to November, one of them from October 2025, as this week's
-- news. An undated item now has to have been fetched inside the window.
-- Items with a published_at are unchanged, and so is the no-window path.

CREATE OR REPLACE FUNCTION vector_search_news(
  query_embedding  VECTOR(1536),
  match_threshold  FLOAT   DEFAULT 0.7,
  match_count      INT     DEFAULT 20,
  filter_category  TEXT    DEFAULT NULL,
  filter_days      INT     DEFAULT 30
)
RETURNS TABLE (
  id           UUID,
  title        TEXT,
  summary      TEXT,
  category     news_category,
  published_at TIMESTAMPTZ,
  url          TEXT,
  similarity   FLOAT
)
LANGUAGE plpgsql STABLE AS $$
DECLARE
  v_since TIMESTAMPTZ;
BEGIN
  IF filter_days IS NULL THEN
    -- No window: walk the HNSW index in distance order. The threshold is
    -- applied after the walk, so a high threshold can return fewer rows.
    RETURN QUERY
      SELECT n.id, n.title, n.summary, n.category, n.published_at, n.url, n.similarity
      FROM (
        SELECT ni.id, ni.title, ni.summary, ni.category, ni.published_at, ni.url,
               1 - (ni.embedding <=> query_embedding) AS similarity
        FROM news_items ni
        WHERE ni.embedding IS NOT NULL
          AND (filter_category IS NULL OR ni.category::TEXT = filter_category)
        ORDER BY ni.embedding <=> query_embedding
        LIMIT match_count
      ) n
      WHERE n.similarity > match_threshold
      ORDER BY n.similarity DESC;
    RETURN;
  END IF;

  -- A window: narrow by published_at first (btree index), then score only
  -- those rows exactly. Scoring every row timed out at 8s once the table
  -- passed ~20,000 rows.
  v_since := NOW() - make_interval(days => filter_days);
  RETURN QUERY
    WITH candidates AS MATERIALIZED (
      SELECT ni.id, ni.title, ni.summary, ni.category, ni.published_at, ni.url, ni.embedding
      FROM news_items ni
      WHERE ni.embedding IS NOT NULL
        AND (ni.published_at >= v_since OR (ni.published_at IS NULL AND ni.fetched_at >= v_since))
        AND (filter_category IS NULL OR ni.category::TEXT = filter_category)
    ),
    scored AS (
      SELECT c.id, c.title, c.summary, c.category, c.published_at, c.url,
             1 - (c.embedding <=> query_embedding) AS similarity
      FROM candidates c
    )
    SELECT s.id, s.title, s.summary, s.category, s.published_at, s.url, s.similarity
    FROM scored s
    WHERE s.similarity > match_threshold
    ORDER BY s.similarity DESC
    LIMIT match_count;
END;
$$;
