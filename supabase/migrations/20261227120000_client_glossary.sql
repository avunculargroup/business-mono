-- ============================================================
-- CLIENT GLOSSARY
-- The terms behind the Brief, and the explainers BTS links to
-- ============================================================
-- Depends on: 20260911050000_client_library.sql (the review columns
-- this copies), 20261224060000_publishers.sql (url_host,
-- publisher_for_host, the approved-publisher list).
--
-- Each section of the Brief ends with chips for the terms it uses: the
-- Mayer Multiple under a Mayer Multiple finding, quantum-resistant
-- cryptography under a headline about quantum computers. A chip opens
-- the term's entry at /glossary/<slug>: a definition, how a figure is
-- worked out, and links to other publishers' explainers.
--
-- Two tables. Entries are authored and Lex-reviewed exactly as library
-- entries are, and publish through the same /compliance queue. Links
-- are vetted one at a time, because a subscriber reads every link under
-- "Explainers" as BTS's choice, the same reason the Brief's headlines
-- gate on an approved publisher:
--
--   * every link needs a named approver before a subscriber can see it;
--   * an article also needs its host to belong to an approved publisher,
--     checked by a trigger at approval, so application code cannot skip
--     it. Videos and papers have no publisher row (youtube.com is a
--     platform, not a publisher), so their per-link approval is the gate.
--
-- How a section finds its terms is not stored. Findings and indicators
-- carry the findings engine's metric key, which an entry lists in
-- metric_keys. Headlines and the Report are matched against an entry's
-- aliases when the page renders. Nothing per edition is written, so a
-- new entry links from every past edition that used its words.
-- ============================================================


-- ------------------------------------------------------------
-- client_glossary_entries
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS client_glossary_entries (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  slug              TEXT NOT NULL UNIQUE
                    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  term              TEXT NOT NULL,

  -- Groups the A to Z page. Not a ranking.
  category          TEXT NOT NULL
                    CHECK (category IN ('indicators', 'bitcoin', 'macro', 'treasury')),

  -- One sentence. Shown under the term on the index and as the entry's lede.
  summary           TEXT NOT NULL,
  body              TEXT NOT NULL DEFAULT '',   -- markdown

  -- Words that link a headline or the Report to this entry. Matched as
  -- whole words; an alias with no lowercase letter (CPI, M2) matches its
  -- exact case, any other alias matches in any case.
  aliases           TEXT[] NOT NULL DEFAULT '{}',

  -- Findings engine keys: an onchain_indicators.key, or macro:<slug>
  -- (macroMetricKey in @platform/shared). A finding or indicator row with
  -- one of these keys links here.
  metric_keys       TEXT[] NOT NULL DEFAULT '{}',

  related_slugs     TEXT[] NOT NULL DEFAULT '{}',

  status            TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'lex_review', 'published', 'archived')),

  last_reviewed_at  TIMESTAMPTZ,
  review_due_date   DATE,
  lex_reviewed_at   TIMESTAMPTZ,
  lex_reviewed_by   UUID REFERENCES team_members(id),
  lex_notes         TEXT,

  created_by        UUID REFERENCES team_members(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- Same rule as client_library_entries: nothing reaches a subscriber
  -- without a named Lex review.
  CONSTRAINT client_glossary_published_requires_lex_review CHECK (
    status <> 'published'
    OR (lex_reviewed_at IS NOT NULL
        AND lex_reviewed_by IS NOT NULL
        AND last_reviewed_at IS NOT NULL)
  )
);

DROP TRIGGER IF EXISTS client_glossary_entries_updated_at ON client_glossary_entries;
CREATE TRIGGER client_glossary_entries_updated_at
  BEFORE UPDATE ON client_glossary_entries
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

COMMENT ON TABLE client_glossary_entries IS
  'The /glossary reference layer: general explanations of terms the Brief uses. Published through the Lex queue on /compliance, like client_library_entries.';


-- ------------------------------------------------------------
-- client_glossary_links
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS client_glossary_links (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id      UUID NOT NULL REFERENCES client_glossary_entries(id) ON DELETE CASCADE,

  kind          TEXT NOT NULL CHECK (kind IN ('article', 'video', 'paper')),
  title         TEXT NOT NULL,      -- as its publisher titled it
  url           TEXT NOT NULL CHECK (url ~* '^https://'),
  source_name   TEXT NOT NULL,      -- publisher, or channel for a video
  length_note   TEXT,               -- '3 min read', 'About 25 min', 'PDF, 22 pages'

  status        TEXT NOT NULL DEFAULT 'proposed'
                CHECK (status IN ('proposed', 'approved', 'withdrawn')),

  -- Set by the gate for an article: the approved publisher its host belongs to.
  publisher_id  UUID REFERENCES publishers(id) ON DELETE SET NULL,

  -- When someone last opened the link and found the page as described.
  checked_at    TIMESTAMPTZ,

  approved_by   UUID REFERENCES team_members(id),
  approved_at   TIMESTAMPTZ,

  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (entry_id, url),

  CONSTRAINT client_glossary_links_approved_by CHECK (
    status <> 'approved'
    OR (approved_by IS NOT NULL AND approved_at IS NOT NULL AND checked_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_client_glossary_links_entry ON client_glossary_links (entry_id);

DROP TRIGGER IF EXISTS client_glossary_links_updated_at ON client_glossary_links;
CREATE TRIGGER client_glossary_links_updated_at
  BEFORE UPDATE ON client_glossary_links
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- The gate. An article becomes visible only from an approved publisher's
-- host, and the publisher it was approved under is recorded beside it.
CREATE OR REPLACE FUNCTION client_glossary_links_enforce_gate()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_publisher UUID;
BEGIN
  IF NEW.status <> 'approved' OR NEW.kind <> 'article' THEN
    RETURN NEW;
  END IF;

  SELECT p.id INTO v_publisher
  FROM publishers p
  WHERE p.id = publisher_for_host(url_host(NEW.url))
    AND p.status = 'approved';

  IF v_publisher IS NULL THEN
    RAISE EXCEPTION 'client_glossary_links: % is not on an approved publisher''s host', url_host(NEW.url);
  END IF;

  NEW.publisher_id := v_publisher;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS client_glossary_links_gate ON client_glossary_links;
CREATE TRIGGER client_glossary_links_gate
  BEFORE INSERT OR UPDATE ON client_glossary_links
  FOR EACH ROW EXECUTE FUNCTION client_glossary_links_enforce_gate();

COMMENT ON TABLE client_glossary_links IS
  'Explainer links on glossary entries. A subscriber sees approved links only; an approved article must be on an approved publisher''s host (client_glossary_links_gate).';


-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------

ALTER TABLE client_glossary_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_glossary_links   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_glossary_entries_team" ON client_glossary_entries;
CREATE POLICY "client_glossary_entries_team" ON client_glossary_entries
  FOR ALL USING (is_team_member());

DROP POLICY IF EXISTS "client_glossary_links_team" ON client_glossary_links;
CREATE POLICY "client_glossary_links_team" ON client_glossary_links
  FOR ALL USING (is_team_member());

-- Both editions read the same glossary: a term means the same thing to a
-- board and to a trustee.
DROP POLICY IF EXISTS "client_glossary_entries_client_read" ON client_glossary_entries;
CREATE POLICY "client_glossary_entries_client_read" ON client_glossary_entries
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND status = 'published'
  );

DROP POLICY IF EXISTS "client_glossary_links_client_read" ON client_glossary_links;
CREATE POLICY "client_glossary_links_client_read" ON client_glossary_links
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND status = 'approved'
    AND EXISTS (
      SELECT 1 FROM client_glossary_entries e
      WHERE e.id = client_glossary_links.entry_id
        AND e.status = 'published'
    )
  );


-- ------------------------------------------------------------
-- Starter entries
-- ------------------------------------------------------------
-- Drafts, for a founder to read and Lex to review on /compliance. Each
-- link below was opened on 27 Dec 2026 and found as described, and is
-- proposed: a founder approves it on /compliance before anyone sees it.
-- General explanations only: what a term means and how a figure is
-- worked out, never what to do about it.

INSERT INTO client_glossary_entries (slug, term, category, summary, body, aliases, metric_keys, related_slugs)
VALUES
(
  'mayer-multiple', 'Mayer Multiple', 'indicators',
  'Bitcoin''s price divided by its own 200-day moving average.',
  E'A reading of 1.0 means the price is level with its 200-day average. Above 1.0 the price is higher than that average, and below 1.0 it is lower.\n\n## How it is worked out\n\n`BTC/USD close ÷ average of the last 200 BTC/USD closes`\n\nMinute uses the US dollar price, the way the measure is usually quoted. It needs 200 days of prices before it shows a reading.\n\n## Background\n\nThe measure is named after Trace Mayer, who popularised it as a way to place the day''s price against its longer trend. It describes where the price sits against its own past. It says nothing about where the price will go.',
  ARRAY['Mayer Multiple', 'Mayer Multiples'],
  ARRAY['mayer_multiple'],
  ARRAY['200-day-moving-average', '200-week-moving-average']
),
(
  '200-day-moving-average', '200-day moving average', 'indicators',
  'The average of bitcoin''s last 200 daily closing prices.',
  E'Each day the newest close is added and the oldest is dropped, so the average moves slowly and smooths out day-to-day swings.\n\n## How it is worked out\n\n`sum of the last 200 BTC/USD daily closes ÷ 200`\n\nMinute quotes it in US dollars. It is also the divisor in the Mayer Multiple.',
  ARRAY['200-day moving average', '200-day average', '200-day MA', '200d MA'],
  ARRAY['ma_200d'],
  ARRAY['mayer-multiple', '200-week-moving-average']
),
(
  '200-week-moving-average', '200-week moving average', 'indicators',
  'The average of bitcoin''s closing prices over the last 200 weeks, about four years.',
  E'Four years is roughly the gap between two Bitcoin halvings, so this average covers about one full supply cycle. It moves far more slowly than the 200-day average.\n\n## How it is worked out\n\nMinute takes the average of the last 1,400 daily BTC/USD closes, which spans the same 200 weeks.',
  ARRAY['200-week moving average', '200-week average', '200-week MA', '200WMA'],
  ARRAY['ma_200w'],
  ARRAY['200-day-moving-average', 'mayer-multiple']
),
(
  'quantum-resistant-cryptography', 'Quantum-resistant cryptography', 'bitcoin',
  'Cryptography built to stay secure against attack by a large quantum computer.',
  E'Bitcoin proves who can spend a coin with digital signatures based on elliptic curves: ECDSA, and since the 2021 Taproot upgrade, Schnorr signatures. A large enough quantum computer running Shor''s algorithm could in principle work out a private key from its public key. Researchers disagree about when, or whether, a machine that large will be built.\n\nThe hash functions Bitcoin uses, such as SHA-256, are less exposed. A quantum computer would weaken them without breaking them.\n\n## What a change would involve\n\nQuantum-resistant schemes use different mathematics, such as lattices or hash-based signatures. In August 2024 the US standards body NIST published its first three post-quantum standards. Moving Bitcoin to such a scheme would take a change to its rules that the network agrees to, and coins would most likely need to move to new addresses.',
  ARRAY['quantum', 'quantum computer', 'quantum computers', 'quantum computing', 'post-quantum', 'quantum-resistant', 'quantum resistance'],
  ARRAY[]::TEXT[],
  ARRAY['elliptic-curve-signatures']
),
(
  'elliptic-curve-signatures', 'Elliptic-curve signatures', 'bitcoin',
  'The mathematics a Bitcoin key uses to prove it can spend a coin.',
  E'A Bitcoin wallet holds a private key, a very large secret number. From it comes a public key, which anyone may see. Spending a coin means signing the transaction with the private key, and anyone can check that signature against the public key without learning the private key.\n\nBitcoin has used ECDSA signatures since 2009, on a curve called secp256k1. The 2021 Taproot upgrade added Schnorr signatures on the same curve, which are smaller and make signing by several parties simpler.',
  ARRAY['ECDSA', 'Schnorr', 'elliptic curve', 'elliptic-curve', 'digital signature', 'digital signatures', 'secp256k1', 'Taproot'],
  ARRAY[]::TEXT[],
  ARRAY['quantum-resistant-cryptography']
),
(
  'm2-money-supply', 'M2 money supply', 'macro',
  'A US measure of money that counts cash, bank deposits and other funds that can be turned into cash quickly.',
  E'The Federal Reserve builds it in layers. M1 is cash held by the public plus checking-type deposits. M2 adds smaller time deposits and retail money market fund balances.\n\n## Where it comes from\n\nThe Federal Reserve publishes M2 each month in its H.6 release, and Minute reads it from FRED, the St. Louis Fed''s data service.',
  ARRAY['M2', 'money supply'],
  ARRAY['macro:us_m2'],
  ARRAY['consumer-price-index']
),
(
  'consumer-price-index', 'Consumer price index (CPI)', 'macro',
  'A measure of the change in prices households pay for a fixed basket of goods and services.',
  E'Each item in the basket is weighted by how much households spend on it. The change in the index over a year is the figure usually reported as the inflation rate.\n\nThe index measures price changes. It does not say whether prices are high or low in any absolute sense.\n\n## Where it comes from\n\nThe Australian Bureau of Statistics publishes Australia''s CPI. The US Bureau of Labor Statistics publishes the US index each month.',
  ARRAY['CPI', 'consumer price index', 'inflation'],
  ARRAY['macro:us_cpi', 'macro:au_cpi'],
  ARRAY['rba-cash-rate', 'm2-money-supply']
),
(
  'rba-cash-rate', 'RBA cash rate', 'macro',
  'The interest rate the Reserve Bank of Australia sets as its target for overnight loans between banks.',
  E'The cash rate target is the Reserve Bank''s main monetary policy tool. The Bank keeps the rate banks charge each other for overnight loans close to the target through its dealings in the money market, and other interest rates in the economy tend to follow it.\n\nThe Reserve Bank''s Monetary Policy Board sets the target and announces each decision in a published statement.',
  ARRAY['cash rate', 'cash rate target', 'RBA cash rate', 'official cash rate'],
  ARRAY['macro:rba_cash_rate'],
  ARRAY['consumer-price-index']
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO client_glossary_links (entry_id, kind, title, url, source_name, length_note, checked_at, sort_order)
SELECT e.id, l.kind, l.title, l.url, l.source_name, l.length_note, TIMESTAMPTZ '2026-12-27 00:00:00+11', l.sort_order
FROM (VALUES
  ('mayer-multiple', 'article', 'Mayer Multiples: The Metric That Helps Call Bitcoin Bubbles and Bottoms',
     'https://www.coindesk.com/markets/2019/02/17/mayer-multiples-the-metric-that-helps-call-bitcoin-bubbles-and-bottoms',
     'CoinDesk', '3 min read', 0),
  ('quantum-resistant-cryptography', 'article', 'Quantum resistance',
     'https://bitcoinops.org/en/topics/quantum-resistance/', 'Bitcoin Optech', '1 min read', 0),
  ('quantum-resistant-cryptography', 'article', 'NIST Releases First 3 Finalized Post-Quantum Encryption Standards',
     'https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards',
     'NIST', '5 min read', 1),
  ('elliptic-curve-signatures', 'video', 'But how does bitcoin actually work?',
     'https://www.youtube.com/watch?v=bBC-nXj3Ng4', '3Blue1Brown on YouTube', 'About 25 min', 0),
  ('elliptic-curve-signatures', 'article', 'Schnorr signatures',
     'https://bitcoinops.org/en/topics/schnorr-signatures/', 'Bitcoin Optech', '4 min read', 1),
  ('m2-money-supply', 'article', 'What is the money supply? Is it important?',
     'https://www.federalreserve.gov/faqs/money_12845.htm', 'Federal Reserve', '1 min read', 0),
  ('m2-money-supply', 'article', 'Measuring money with M2',
     'https://fred.stlouisfed.org/blog/2026/09/measuring-money-with-m2', 'FRED Blog', '2 min read', 1),
  ('consumer-price-index', 'article', 'Inflation and its Measurement',
     'https://www.rba.gov.au/education/resources/explainers/inflation-and-its-measurement.html',
     'Reserve Bank of Australia', '7 min read', 0),
  ('consumer-price-index', 'article', 'Consumer Price Index Frequently Asked Questions',
     'https://www.bls.gov/cpi/questions-and-answers.htm', 'US Bureau of Labor Statistics', NULL, 1),
  ('rba-cash-rate', 'article', 'What is Monetary Policy?',
     'https://www.rba.gov.au/education/resources/explainers/what-is-monetary-policy.html',
     'Reserve Bank of Australia', '5 min read', 0)
) AS l(slug, kind, title, url, source_name, length_note, sort_order)
JOIN client_glossary_entries e ON e.slug = l.slug
ON CONFLICT (entry_id, url) DO NOTHING;


-- ------------------------------------------------------------
-- Usage counts: the glossary is a section
-- ------------------------------------------------------------
-- Every route an edition can show is a section a visit is counted
-- against (CLIENT_SECTIONS in packages/data; apps/client/lib/usage.test.ts
-- reads this list back from the newest migration that sets it). The
-- glossary sits in Reference, so its visits count as reference days.

ALTER TABLE client_section_visits DROP CONSTRAINT IF EXISTS client_section_visits_section_check;
ALTER TABLE client_section_visits ADD CONSTRAINT client_section_visits_section_check
  CHECK (section IN (
    'brief',
    'reference',
    'editions',
    'indicators',
    'signals',
    'register',
    'library',
    'glossary',
    'prepare',
    'account'
  ));

CREATE OR REPLACE VIEW v_client_usage WITH (security_invoker = true) AS
  SELECT
    u.id                         AS client_user_id,
    u.full_name,
    u.status                     AS seat_status,
    a.id                         AS account_id,
    a.display_name               AS account_name,
    a.client_type,
    u.last_seen_at,
    COUNT(v.id) FILTER (WHERE v.section = 'brief')    AS brief_days_28d,
    COUNT(v.id) FILTER (WHERE v.section IN
      ('reference', 'editions', 'indicators', 'signals', 'register', 'library', 'glossary'))
                                                       AS reference_days_28d,
    COUNT(v.id) FILTER (WHERE v.section = 'prepare')  AS prepare_days_28d,
    COUNT(v.id) FILTER (WHERE v.section = 'account')  AS account_days_28d,
    COUNT(DISTINCT v.visited_on)                       AS active_days_28d,
    (SELECT COUNT(*) FROM prepare_generations g
      WHERE g.client_user_id = u.id
        AND g.event = 'exported'
        AND g.generated_at >= NOW() - INTERVAL '28 days') AS packs_exported_28d,
    (SELECT COUNT(*) FROM prepare_generations g
      WHERE g.client_user_id = u.id
        AND g.event = 'exported')                     AS packs_exported_total
  FROM client_users u
  JOIN client_accounts a ON a.id = u.account_id
  LEFT JOIN client_section_visits v
    ON v.client_user_id = u.id
   AND v.visited_on >= CURRENT_DATE - 27
  GROUP BY u.id, a.id;
