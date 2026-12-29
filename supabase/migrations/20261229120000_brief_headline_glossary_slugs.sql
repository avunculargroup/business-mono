-- Glossary chips from a headline's story summary
--
-- The Brief's headlines section links a glossary term when a headline title
-- uses one of the term's words. Chris asked whether the story itself could
-- link too. Matching whole article bodies over-links: on 27 to 29 Dec 2026
-- "quantum" matched eight stories, most of them not about quantum. The
-- one-paragraph summary news_items keeps for each story matched two, both
-- right. So this matches the summary as well as the title.
--
-- news_items is team-only, and the summary is BTS's internal text that a
-- subscriber never reads. This function does the match inside the database
-- and returns only (headline id, glossary slug) pairs, so no summary leaves
-- it. Matching follows apps/client/lib/glossary.ts: the term or an alias as a
-- whole word; an alias with no lowercase letter (CPI, DXY) in its exact case,
-- any other in any case. Only published entries, only live headlines of a
-- published edition.

CREATE OR REPLACE FUNCTION brief_headline_glossary_slugs(p_edition_id UUID)
RETURNS TABLE (headline_id UUID, slug TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH allowed AS (
    SELECT current_client_account_id() IS NOT NULL OR is_team_member() AS ok
  ),
  stories AS (
    SELECT h.id, n.summary
    FROM brief_headlines h
    JOIN brief_headline_editions e ON e.id = h.edition_id AND e.status = 'published'
    JOIN news_items n ON n.id = h.news_item_id
    WHERE h.edition_id = p_edition_id
      AND h.withdrawn_at IS NULL
      AND coalesce(n.summary, '') <> ''
  ),
  words AS (
    SELECT g.slug, w.word
    FROM client_glossary_entries g
    CROSS JOIN LATERAL unnest(array[g.term] || g.aliases) AS w(word)
    WHERE g.status = 'published' AND btrim(w.word) <> ''
  ),
  patterns AS (
    SELECT slug,
           word !~ '[[:lower:]]' AS exact_case,
           '(?<![[:alnum:]])'
             || regexp_replace(word, '([.*+?^${}()|\[\]\\])', '\\\1', 'g')
             || '(?![[:alnum:]])' AS pattern
    FROM words
  )
  SELECT DISTINCT s.id, p.slug
  FROM stories s
  JOIN patterns p
    ON CASE WHEN p.exact_case THEN s.summary ~ p.pattern ELSE s.summary ~* p.pattern END
  WHERE (SELECT ok FROM allowed);
$$;

REVOKE ALL ON FUNCTION brief_headline_glossary_slugs(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION brief_headline_glossary_slugs(UUID) TO authenticated;

COMMENT ON FUNCTION brief_headline_glossary_slugs(UUID) IS
  'Glossary slugs each live headline''s story summary uses, as (headline_id, slug). Returns no summary text. Clients and team only.';
