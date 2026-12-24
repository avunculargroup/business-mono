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
-- Publishing, and vetting on first sight
-- ------------------------------------------------------------

-- A third publisher status. A platform (Facebook, X, LinkedIn, YouTube,
-- Medium, Substack...) is never approved as a whole, because anyone can post
-- there; each of its stories is vetted on its own. Its hosts are claimed, so
-- they stay off the To vet list.
ALTER TABLE publishers DROP CONSTRAINT IF EXISTS publishers_status_check;
ALTER TABLE publishers ADD CONSTRAINT publishers_status_check
  CHECK (status IN ('approved', 'ignored', 'platform'));

-- A curated story from a site nobody has vetted now reaches the morning
-- review, withheld, with Lex's view of the site. A founder approves the site
-- (and the story with it) or keeps just the story.
ALTER TABLE brief_headline_reviews
  ADD COLUMN IF NOT EXISTS site_host       TEXT,
  ADD COLUMN IF NOT EXISTS site_suggestion TEXT CHECK (site_suggestion IS NULL OR site_suggestion IN ('approve', 'ignore')),
  ADD COLUMN IF NOT EXISTS site_name       TEXT,
  ADD COLUMN IF NOT EXISTS site_reason     TEXT,
  ADD COLUMN IF NOT EXISTS story_vetted_by UUID REFERENCES team_members(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS story_vetted_at TIMESTAMPTZ;

-- The gate, widened by one case: a story a founder kept on its own, with no
-- approved publisher behind it. Every other headline still needs both an
-- approved publisher and a passing review.
CREATE OR REPLACE FUNCTION brief_headlines_enforce_gate()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.news_item_id IS NULL THEN
    RAISE EXCEPTION 'brief_headlines: a new headline needs a news_items parent';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM brief_headline_reviews r
    WHERE r.edition_id = NEW.edition_id
      AND r.news_item_id = NEW.news_item_id
      AND r.verdict IN ('neutral', 'reinstated')
  ) THEN
    RAISE EXCEPTION 'brief_headlines: % has no passing review in this edition', NEW.news_item_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM news_items ni
    JOIN publishers p ON p.id = ni.publisher_id
    WHERE ni.id = NEW.news_item_id AND p.status = 'approved'
  ) AND NOT EXISTS (
    SELECT 1 FROM brief_headline_reviews r
    WHERE r.edition_id = NEW.edition_id
      AND r.news_item_id = NEW.news_item_id
      AND r.verdict = 'reinstated'
      AND r.story_vetted_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'brief_headlines: % has no approved publisher and was not vetted on its own', NEW.news_item_id;
  END IF;

  RETURN NEW;
END;
$$;

-- The name a headline carries: the approved or platform publisher's, else the
-- story's own host.
CREATE OR REPLACE FUNCTION brief_headline_source_name(p_item_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT coalesce(
    CASE WHEN p.status IN ('approved', 'platform') THEN p.name END,
    ni.url_host,
    nullif(btrim(ni.source_name), '')
  )
  FROM news_items ni
  LEFT JOIN publishers p ON p.id = ni.publisher_id
  WHERE ni.id = p_item_id
$$;

-- Copies one passing review into brief_headlines. Shared by publish,
-- reinstate and keep, so the three can't drift.
CREATE OR REPLACE FUNCTION insert_brief_headline(p_review_id UUID)
RETURNS INT
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_count INT;
BEGIN
  INSERT INTO brief_headlines (edition_id, news_item_id, title, source_name, source_url, category, published_at, paywalled)
  SELECT r.edition_id, ni.id, coalesce(nullif(btrim(r.title), ''), ni.title), brief_headline_source_name(ni.id),
         coalesce(ni.canonical_url, ni.url), ni.category::text, ni.published_at, coalesce(ni.paywalled, false)
  FROM brief_headline_reviews r
  JOIN news_items ni ON ni.id = r.news_item_id
  WHERE r.id = p_review_id
  ON CONFLICT (edition_id, news_item_id) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

-- Copies every passing review into brief_headlines and marks the edition
-- published, or empty if none passed. The gate trigger checks each row again.
-- Only a pending edition publishes: one already seen by subscribers is never
-- replaced.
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

  UPDATE brief_headline_editions e
  SET status = CASE WHEN v_count > 0 THEN 'published' ELSE 'empty' END,
      published_at = now()
  WHERE e.id = p_edition_id;

  RETURN QUERY SELECT CASE WHEN v_count > 0 THEN 'published' ELSE 'empty' END, v_count;
END;
$$;

-- Reinstate needs an approved publisher behind the story now; a story from a
-- site nobody has vetted is kept with keep_brief_story instead.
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

-- Keep one story from a site nobody has vetted, or from a platform, without
-- approving the site. Recorded against the founder who kept it.
CREATE OR REPLACE FUNCTION keep_brief_story(p_review_id UUID)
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
    RAISE EXCEPTION 'keep_brief_story: no review %', p_review_id;
  END IF;
  IF r.verdict <> 'withheld' OR r.eligibility <> 'unvetted_publisher' OR r.news_item_id IS NULL THEN
    RAISE EXCEPTION 'keep_brief_story: only a story waiting on a site''s vetting can be kept on its own';
  END IF;

  UPDATE brief_headline_reviews
  SET verdict = 'reinstated', decided_by = auth.uid(), decided_at = now(),
      story_vetted_by = auth.uid(), story_vetted_at = now()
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

REVOKE EXECUTE ON FUNCTION brief_headline_source_name(UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION insert_brief_headline(UUID) FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION keep_brief_story(UUID) FROM anon, PUBLIC;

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
-- off in /routines once the first fortnight looks right. vet_notify_ids is who
-- gets the "sites to vet" email: Chris asked for it to come to him. Left alone
-- if a founder has already set it.
UPDATE routines
SET action_config = coalesce(action_config, '{}'::jsonb) || jsonb_build_object(
      'brief_headlines',
      jsonb_build_object(
        'enabled', true, 'review_mode', true, 'min_items', 3, 'max_items', 6,
        'vet_notify_ids',
        coalesce((SELECT jsonb_agg(id) FROM team_members WHERE full_name = 'Chris Pollard'), '[]'::jsonb)
      )
    )
WHERE action_type = 'news_curation'
  AND NOT (coalesce(action_config, '{}'::jsonb) ? 'brief_headlines');

-- ------------------------------------------------------------
-- Platforms and a starter list of quality sites
-- ------------------------------------------------------------

DO $$
DECLARE
  v_row RECORD;
  v_publisher UUID;
BEGIN
  -- Platforms: each story vetted on its own. A host someone already holds is
  -- left as it is.
  FOR v_row IN
    SELECT * FROM (VALUES
      ('Facebook', 'facebook.com'), ('Instagram', 'instagram.com'), ('X', 'x.com'), ('X', 'twitter.com'),
      ('LinkedIn', 'linkedin.com'), ('YouTube', 'youtube.com'), ('YouTube', 'youtu.be'), ('TikTok', 'tiktok.com'),
      ('Threads', 'threads.net'), ('Reddit', 'reddit.com'), ('Medium', 'medium.com'), ('Substack', 'substack.com')
    ) AS t(name, host)
  LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM publisher_domains WHERE host = v_row.host);
    SELECT id INTO v_publisher FROM publishers WHERE name = v_row.name AND status = 'platform';
    IF v_publisher IS NULL THEN
      INSERT INTO publishers (name, status, notes)
      VALUES (v_row.name, 'platform', 'Platform: each story is vetted on its own')
      RETURNING id INTO v_publisher;
    END IF;
    INSERT INTO publisher_domains (host, publisher_id) VALUES (v_row.host, v_publisher);
  END LOOP;

  -- Known quality sites, approved from day one. A host someone already holds
  -- is skipped; a name that matches an existing publisher gains the host.
  FOR v_row IN
    SELECT * FROM (VALUES
      -- Central banks, regulators and official bodies
      ('Reserve Bank of Australia', 'rba.gov.au'), ('Australian Treasury', 'treasury.gov.au'),
      ('ASIC', 'asic.gov.au'), ('APRA', 'apra.gov.au'), ('AUSTRAC', 'austrac.gov.au'), ('ATO', 'ato.gov.au'),
      ('Australian Bureau of Statistics', 'abs.gov.au'), ('Federal Reserve', 'federalreserve.gov'),
      ('Federal Reserve Bank of New York', 'newyorkfed.org'), ('Federal Reserve Bank of St. Louis', 'stlouisfed.org'),
      ('US Treasury', 'treasury.gov'), ('SEC Press Releases', 'sec.gov'), ('CFTC', 'cftc.gov'),
      ('Bureau of Labor Statistics', 'bls.gov'), ('Bureau of Economic Analysis', 'bea.gov'),
      ('ECB — Publications', 'ecb.europa.eu'), ('European Stability Mechanism', 'esm.europa.eu'),
      ('ESMA', 'esma.europa.eu'), ('Bank of England', 'bankofengland.co.uk'), ('FCA', 'fca.org.uk'),
      ('Bank of Japan', 'boj.or.jp'), ('Monetary Authority of Singapore', 'mas.gov.sg'),
      ('BIS — Research papers', 'bis.org'), ('IMF', 'imf.org'), ('World Bank', 'worldbank.org'),
      ('OECD', 'oecd.org'), ('Financial Stability Board', 'fsb.org'), ('IOSCO', 'iosco.org'),
      -- Research
      ('Brookings', 'brookings.edu'), ('PIIE', 'piie.com'), ('NBER', 'nber.org'),
      ('Yale Budget Lab', 'budgetlab.yale.edu'), ('Council on Foreign Relations', 'cfr.org'),
      -- Wires and major press
      ('Reuters Finance', 'reuters.com'), ('AP News', 'apnews.com'), ('Bloomberg Markets', 'bloomberg.com'),
      ('FT Markets', 'ft.com'), ('The Wall Street Journal', 'wsj.com'), ('The Economist', 'economist.com'),
      ('CNBC', 'cnbc.com'), ('Australian Financial Review', 'afr.com'), ('ABC News', 'abc.net.au'),
      ('Sydney Morning Herald', 'smh.com.au'), ('The Australian', 'theaustralian.com.au'),
      ('BBC', 'bbc.co.uk'), ('BBC', 'bbc.com'), ('The New York Times', 'nytimes.com'),
      ('The Guardian', 'theguardian.com'), ('Axios', 'axios.com'), ('MarketWatch', 'marketwatch.com'),
      ('Barron''s', 'barrons.com'),
      -- Bitcoin and digital assets
      ('Coindesk', 'coindesk.com'), ('The Block', 'theblock.co'), ('Bitcoin Magazine', 'bitcoinmagazine.com'),
      ('Decrypt', 'decrypt.co'), ('Cointelegraph', 'cointelegraph.com'), ('Blockworks', 'blockworks.co'),
      ('DL News', 'dlnews.com'), ('Protos', 'protos.com'), ('BitcoinTreasuries', 'bitcointreasuries.net'),
      -- Asset managers' research
      ('J.P. Morgan', 'jpmorgan.com'), ('BlackRock', 'blackrock.com'), ('Fidelity Digital Assets', 'fidelitydigitalassets.com'),
      ('VanEck', 'vaneck.com'), ('ARK Invest', 'ark-invest.com'), ('Galaxy', 'galaxy.com'),
      ('CoinShares', 'coinshares.com'), ('Kaiko', 'kaiko.com')
    ) AS t(name, host)
  LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM publisher_domains WHERE host = v_row.host);
    SELECT id INTO v_publisher FROM publishers
    WHERE lower(name) = lower(v_row.name) AND status = 'approved'
    ORDER BY created_at LIMIT 1;
    IF v_publisher IS NULL THEN
      INSERT INTO publishers (name, status, notes)
      VALUES (v_row.name, 'approved', 'Starter list of known quality sites')
      RETURNING id INTO v_publisher;
    END IF;
    INSERT INTO publisher_domains (host, publisher_id) VALUES (v_row.host, v_publisher);
    PERFORM backfill_host_publisher(v_row.host);
  END LOOP;
END;
$$;
