-- Content inbox: link each draft to the news story it was written from, and
-- count the pipeline by status in one read.
--
-- Charlie drafts social posts in pairs (LinkedIn + X) from one news story. The
-- /content inbox lists stories, not drafts, so it needs the story on the row.
-- Until now the link lived only in agent_activity.proposed_actions.

ALTER TABLE content_items
  ADD COLUMN IF NOT EXISTS news_item_id UUID NULL REFERENCES news_items(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_content_items_news_item_id
  ON content_items(news_item_id)
  WHERE news_item_id IS NOT NULL;

-- Backfill from the drafting activity. Every social_post_drafted row carries the
-- story id in proposed_actions[0].story_id and the content item in entity_id
-- (TEXT, hence the cast). The join on news_items drops any story since deleted,
-- so the foreign key cannot fail. Drafts with no matching row stay NULL.
UPDATE content_items ci
SET news_item_id = n.id
FROM agent_activity a
JOIN news_items n ON n.id::text = a.proposed_actions -> 0 ->> 'story_id'
WHERE a.action = 'social_post_drafted'
  AND a.entity_id = ci.id::text
  AND ci.news_item_id IS NULL;

-- One grouped count for the inbox's stage tabs. SECURITY INVOKER, so RLS on
-- content_items decides what is counted: a Minute subscriber counts nothing.
CREATE OR REPLACE FUNCTION content_status_counts()
RETURNS TABLE (status TEXT, count BIGINT)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT ci.status, count(*)::bigint
  FROM content_items ci
  GROUP BY ci.status;
$$;

REVOKE EXECUTE ON FUNCTION content_status_counts() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION content_status_counts() FROM anon;
GRANT EXECUTE ON FUNCTION content_status_counts() TO authenticated;
