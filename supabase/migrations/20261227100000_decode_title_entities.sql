-- Headlines in Minute showed HTML code, as in "Anthropic&#39;s Claude Goes From
-- Crypto Threat to Crypto Researcher" (Galaxy — Research, 25 Dec 2026).
--
-- Report-watch reads an HTML article's title from its <h1> or <title> and
-- stripped the tags but never decoded entities. cleanNewsTitle, which the
-- headlines run uses, didn't decode them either. Both decode now
-- (@platform/shared decodeHtmlEntities). This puts right the titles already
-- stored, and takes a trailing " · Publisher" off Brief titles, as
-- cleanNewsTitle now does for new ones ("… on Polymarket · TFTC").

CREATE FUNCTION pg_temp.decode_html_entities(p_text TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v TEXT := p_text;
  v_prev TEXT;
  m TEXT[];
  i INT;
BEGIN
  IF v IS NULL THEN
    RETURN NULL;
  END IF;
  FOR i IN 1..3 LOOP
    v_prev := v;
    LOOP
      m := regexp_match(v, '&#([0-9]{1,7});');
      EXIT WHEN m IS NULL;
      v := replace(v, '&#' || m[1] || ';',
        CASE WHEN m[1]::int BETWEEN 1 AND 1114111 AND NOT m[1]::int BETWEEN 55296 AND 57343
             THEN chr(m[1]::int) ELSE '&#' || m[1] || E'\u0001' END);
    END LOOP;
    LOOP
      m := regexp_match(v, '&#[xX]([0-9a-fA-F]{1,6});');
      EXIT WHEN m IS NULL;
      v := regexp_replace(v, '&#[xX]' || m[1] || ';',
        chr(('x' || lpad(m[1], 8, '0'))::bit(32)::int), 'g');
    END LOOP;
    v := replace(v, '&ndash;', '–');
    v := replace(v, '&mdash;', '—');
    v := replace(v, '&lsquo;', '‘');
    v := replace(v, '&rsquo;', '’');
    v := replace(v, '&ldquo;', '“');
    v := replace(v, '&rdquo;', '”');
    v := replace(v, '&hellip;', '…');
    v := replace(v, '&middot;', '·');
    v := replace(v, '&nbsp;', ' ');
    v := replace(v, '&quot;', '"');
    v := replace(v, '&apos;', '''');
    v := replace(v, '&lt;', '<');
    v := replace(v, '&gt;', '>');
    v := replace(v, '&amp;', '&');
    EXIT WHEN v = v_prev;
  END LOOP;
  -- An out-of-range number was parked with \u0001 so the loop moves on.
  RETURN replace(replace(v, E'\u0001', ';'), E'\u00a0', ' ');
END;
$$;

-- The Brief's trailing " · Publisher": short, and not a sentence.
CREATE FUNCTION pg_temp.strip_dot_suffix(p_text TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  m TEXT[];
BEGIN
  m := regexp_match(p_text, '^(.*\S)\s+·\s+([^·]{1,60})$');
  IF m IS NULL
     OR length(btrim(m[1])) < 3
     OR array_length(regexp_split_to_array(btrim(m[2]), '\s+'), 1) > 6
     OR btrim(m[2]) ~ '[.!?]$' THEN
    RETURN p_text;
  END IF;
  RETURN btrim(m[1]);
END;
$$;

UPDATE news_items
SET title = pg_temp.decode_html_entities(title)
WHERE title ~ '&(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z]+);'
  AND title IS DISTINCT FROM pg_temp.decode_html_entities(title);

UPDATE brief_headline_reviews
SET title = pg_temp.strip_dot_suffix(pg_temp.decode_html_entities(title))
WHERE title IS NOT NULL
  AND title IS DISTINCT FROM pg_temp.strip_dot_suffix(pg_temp.decode_html_entities(title));

UPDATE brief_headlines
SET title = pg_temp.strip_dot_suffix(pg_temp.decode_html_entities(title))
WHERE title IS DISTINCT FROM pg_temp.strip_dot_suffix(pg_temp.decode_html_entities(title));

DROP FUNCTION pg_temp.strip_dot_suffix(TEXT);
DROP FUNCTION pg_temp.decode_html_entities(TEXT);
