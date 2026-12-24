-- Publishers: who wrote an item, kept apart from how it reached us.
--
-- news_sources is an ingestion table (its CHECK wants a feed, an inbox, a
-- channel or a report watch), so a publisher found only by search, such as
-- CryptoSlate, has nowhere to be vetted there. A publisher is who wrote it; a
-- source is how it reached us. One publisher can have several sources (The
-- Block: RSS and email) or none.
--
-- The vetting decision is what the Brief's headlines gate on: a headline needs
-- a publisher a founder has approved. The reason is editorial: a subscriber
-- reads everything under "In the news" as BTS's selection, and Rex's search
-- finds aggregators, personal blogs and social posts as readily as newsrooms.
--
-- Spec: "Feature Spec — Headlines in The Brief (Minute)", Decisions 4, 12, 13.
-- Team-only throughout: a subscriber never reads publishers or their domains.

CREATE TABLE IF NOT EXISTS publishers (
  id                      UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name                    TEXT        NOT NULL,  -- shown on the Brief and in the team email
  status                  TEXT        NOT NULL CHECK (status IN ('approved', 'ignored')),
  ignore_reason           TEXT        CHECK (ignore_reason IS NULL OR ignore_reason IN (
                                        'aggregator', 'personal_blog', 'social', 'paywalled_research',
                                        'vendor_marketing', 'other')),
  redistribution_default  TEXT        NOT NULL DEFAULT 'internal_only'
                                      CHECK (redistribution_default IN ('internal_only', 'quotable', 'client_shareable')),
  notes                   TEXT,
  decided_by              UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  decided_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT publishers_ignore_reason_iff_ignored CHECK ((status = 'ignored') = (ignore_reason IS NOT NULL))
);

DROP TRIGGER IF EXISTS publishers_updated_at ON publishers;
CREATE TRIGGER publishers_updated_at
  BEFORE UPDATE ON publishers
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- The host is the primary key, so one host can never belong to two publishers.
CREATE TABLE IF NOT EXISTS publisher_domains (
  host          TEXT        PRIMARY KEY
                            CHECK (host = lower(host) AND host !~ '^www\.' AND host ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  publisher_id  UUID        NOT NULL REFERENCES publishers(id) ON DELETE CASCADE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_publisher_domains_publisher ON publisher_domains (publisher_id);

ALTER TABLE news_sources ADD COLUMN IF NOT EXISTS publisher_id UUID REFERENCES publishers(id) ON DELETE SET NULL;
ALTER TABLE news_items   ADD COLUMN IF NOT EXISTS publisher_id UUID REFERENCES publishers(id) ON DELETE SET NULL;

-- ------------------------------------------------------------
-- Hosts
-- ------------------------------------------------------------

-- The bare lowercase host of an http(s) URL, without www. NULL for email://
-- and every other synthetic URL, so no newsletter slug is ever mistaken for a
-- publisher's host.
CREATE OR REPLACE FUNCTION url_host(p_url TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE WHEN p_url ~* '^https?://'
    THEN regexp_replace(lower(substring(p_url from '://([^/:?#]+)')), '^www\.', '')
  END;
$$;

-- Resolved link first: a followed link's canonical_url is the page itself.
ALTER TABLE news_items ADD COLUMN IF NOT EXISTS url_host TEXT
  GENERATED ALWAYS AS (url_host(coalesce(canonical_url, url))) STORED;

CREATE INDEX IF NOT EXISTS idx_news_items_publisher ON news_items (publisher_id);
CREATE INDEX IF NOT EXISTS idx_news_items_unvetted_host ON news_items (url_host, fetched_at DESC)
  WHERE publisher_id IS NULL;

-- The publisher a host belongs to. An exact row wins; otherwise one level of
-- subdomain falls back, so au.investing.com matches investing.com.
CREATE OR REPLACE FUNCTION publisher_for_host(p_host TEXT)
RETURNS UUID
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT publisher_id FROM publisher_domains
  WHERE p_host IS NOT NULL
    AND host IN (p_host, regexp_replace(p_host, '^[^.]+\.(?=[^.]+\.[^.]+)', ''))
  ORDER BY length(host) DESC
  LIMIT 1;
$$;

-- The publisher one news_items row belongs to, by the rule for its path.
--
--   Feed items, email issues, report watch: the source's publisher, else the host's.
--   Links followed out of a newsletter: the linked page's publisher, never the
--   newsletter's. A newsletter is a channel, not the publisher of what it links
--   to. Those links reach news_items already unwrapped (lib/urlClean.ts, since
--   October 2026), and a tracking host that slipped through belongs to no
--   publisher, so it stays unattributed and never reaches the Brief.
--   Search results (no source): the host's.
CREATE OR REPLACE FUNCTION news_item_publisher(p_source_id UUID, p_url TEXT, p_canonical_url TEXT)
RETURNS UUID
LANGUAGE plpgsql STABLE
SET search_path = public
AS $$
DECLARE
  v_src_pub  UUID;
  v_src_type TEXT;
  v_host     TEXT := url_host(coalesce(p_canonical_url, p_url));
BEGIN
  SELECT s.publisher_id, s.source_type INTO v_src_pub, v_src_type
  FROM news_sources s WHERE s.id = p_source_id;

  IF v_src_type = 'email' AND url_host(p_url) IS NOT NULL THEN
    RETURN publisher_for_host(v_host);
  END IF;

  RETURN coalesce(v_src_pub, publisher_for_host(v_host));
END;
$$;

-- Stamps publisher_id on every new row, whichever path ingested it, and puts
-- the approved publisher's name in source_name. That also replaces the bare
-- hostname Rex's search falls back to ("cryptoslate.com") in the team email.
-- Fires again when canonical_url is set later. url_host is computed here
-- rather than read from the column: stored generated columns are computed
-- after BEFORE triggers run.
CREATE OR REPLACE FUNCTION news_items_stamp_publisher()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_name   TEXT;
  v_status TEXT;
BEGIN
  IF NEW.publisher_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.canonical_url IS DISTINCT FROM OLD.canonical_url) THEN
    NEW.publisher_id := news_item_publisher(NEW.source_id, NEW.url, NEW.canonical_url);
  END IF;

  IF NEW.publisher_id IS NOT NULL THEN
    SELECT name, status INTO v_name, v_status FROM publishers WHERE id = NEW.publisher_id;
    IF v_status = 'approved' THEN
      NEW.source_name := v_name;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS news_items_publisher ON news_items;
CREATE TRIGGER news_items_publisher
  BEFORE INSERT OR UPDATE OF canonical_url ON news_items
  FOR EACH ROW EXECUTE FUNCTION news_items_stamp_publisher();

-- ------------------------------------------------------------
-- RLS: team only, no client policy
-- ------------------------------------------------------------

ALTER TABLE publishers        ENABLE ROW LEVEL SECURITY;
ALTER TABLE publisher_domains ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "publishers_team" ON publishers;
CREATE POLICY "publishers_team" ON publishers
  FOR ALL USING (is_team_member());

DROP POLICY IF EXISTS "publisher_domains_team" ON publisher_domains;
CREATE POLICY "publisher_domains_team" ON publisher_domains
  FOR ALL USING (is_team_member());

-- ------------------------------------------------------------
-- Seed and backfill
-- ------------------------------------------------------------

DO $$
DECLARE
  v_conflicts TEXT;
BEGIN
  -- Only on the first run: once publishers exist, they are a founder's to edit.
  IF EXISTS (SELECT 1 FROM publishers) THEN
    RETURN;
  END IF;

  -- One approved publisher per distinct source name, so The Block and The
  -- Bitcoin Layer each become one publisher with two sources. The most
  -- restrictive redistribution default among its sources carries over.
  INSERT INTO publishers (name, status, redistribution_default, notes)
  SELECT
    s.name,
    'approved',
    CASE
      WHEN bool_or(s.redistribution_default = 'internal_only') THEN 'internal_only'
      WHEN bool_or(s.redistribution_default = 'quotable') THEN 'quotable'
      ELSE 'client_shareable'
    END,
    'Seeded from news_sources on migration'
  FROM news_sources s
  WHERE btrim(s.name) <> ''
  GROUP BY s.name;

  UPDATE news_sources s SET publisher_id = p.id
  FROM publishers p
  WHERE p.name = s.name AND s.publisher_id IS NULL;

  -- Domains from observed article hosts: every host with 3 or more of a feed
  -- source's items. That catches ft.com for FT Markets even though its feed
  -- lives elsewhere. Email sources are left out: their http items are links
  -- they followed, and those hosts are other publishers'.
  CREATE TEMP TABLE seed_hosts ON COMMIT DROP AS
  SELECT ni.url_host AS host, s.publisher_id
  FROM news_items ni
  JOIN news_sources s ON s.id = ni.source_id
  WHERE s.source_type <> 'email'
    AND s.publisher_id IS NOT NULL
    AND ni.url_host IS NOT NULL
    AND ni.url_host ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'
  GROUP BY ni.url_host, s.publisher_id
  HAVING count(*) >= 3;

  -- A host seen under two publishers is listed, not inserted (a podcast
  -- platform such as fountain.fm hosts many shows). A founder maps it.
  SELECT string_agg(host, ', ' ORDER BY host) INTO v_conflicts
  FROM (SELECT host FROM seed_hosts GROUP BY host HAVING count(DISTINCT publisher_id) > 1) c;
  IF v_conflicts IS NOT NULL THEN
    RAISE NOTICE 'publisher seed: hosts under more than one publisher, not inserted: %', v_conflicts;
  END IF;

  INSERT INTO publisher_domains (host, publisher_id)
  SELECT host, min(publisher_id::text)::uuid
  FROM seed_hosts
  GROUP BY host
  HAVING count(DISTINCT publisher_id) = 1
  ON CONFLICT (host) DO NOTHING;

  -- The last 90 days get their publisher and, where approved, its name.
  UPDATE news_items ni
  SET publisher_id = news_item_publisher(ni.source_id, ni.url, ni.canonical_url)
  WHERE ni.fetched_at > now() - interval '90 days'
    AND ni.publisher_id IS NULL;

  UPDATE news_items ni
  SET source_name = p.name
  FROM publishers p
  WHERE p.id = ni.publisher_id
    AND p.status = 'approved'
    AND ni.fetched_at > now() - interval '90 days'
    AND ni.source_name IS DISTINCT FROM p.name;
END;
$$;

-- Check after apply:
--   SELECT url_host('email://the-block/abc');               -- NULL
--   SELECT count(*) FROM publishers;                        -- one per distinct source name
--   SELECT p.name, count(*) FROM news_sources s JOIN publishers p ON p.id = s.publisher_id
--     WHERE p.name IN ('The Block', 'The Bitcoin Layer') GROUP BY 1;   -- 2 each
--   SELECT source_name FROM news_items WHERE url_host = 'ft.com' AND source_id IS NULL LIMIT 5;
