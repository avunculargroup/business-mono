-- ============================================================
-- CLIENT LAW AND RULINGS
-- Legislation, rulings and court decisions, at /law
-- ============================================================
-- Depends on: 20261227120000_client_glossary.sql (the review columns
-- this copies, and the client_section_visits CHECK it widens),
-- 20261213000000_register_corporate_only.sql (current_client_type),
-- 20261224060000_publishers.sql (url_host).
--
-- Reference's Precedent group gains a third section beside the
-- Register and the Library: the law itself, and what the ATO,
-- tribunals and courts have said about it. Three kinds share one
-- table, because a reader moves between them (a section, the ruling
-- on it, the case that applied it) and a pack cites them in one list:
--
--   * legislation: a section or a regulation, linked to the Federal
--     Register of Legislation, with the compilation that was checked
--     and the date it comes into force if it has not yet;
--   * ruling: an ATO ruling or determination, or a regulator's
--     published position;
--   * case: a tribunal or court decision.
--
-- Every entry is entered by hand in HQ for now (Dec 2026). It is
-- authored and Lex-reviewed exactly as a glossary entry is, and
-- publishes through the same /compliance queue.
--
-- Two rules sit in the database so application code cannot skip them:
--
--   * a source link must be on a host in client_law_source_hosts, the
--     list of primary and official sources (client_law_sources_gate);
--   * an entry publishes only with a primary source and a dated
--     standing check (client_law_entries_publish_gate and the CHECK).
--
-- Standing is the part that ages. A case can be overturned and a
-- ruling withdrawn after Minute has published it, and a section can be
-- repealed, so each entry carries its standing, when someone last
-- checked it, and when it is due to be checked again. A standing check
-- is a statement of fact, recorded by a founder on /compliance, and it
-- does not reopen the Lex review.
-- ============================================================


-- ------------------------------------------------------------
-- client_law_source_hosts
-- ------------------------------------------------------------
-- The primary and official sources an entry may link to. A host
-- matches itself and any subdomain of itself, so judgments.fedcourt
-- .gov.au matches fedcourt.gov.au.

CREATE TABLE IF NOT EXISTS client_law_source_hosts (
  host        TEXT PRIMARY KEY CHECK (host ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  name        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE client_law_source_hosts IS
  'Hosts a /law entry may link to: legislation registers, the ATO''s legal database, tribunals, courts and regulators. client_law_sources_gate enforces it.';

INSERT INTO client_law_source_hosts (host, name) VALUES
  ('legislation.gov.au',            'Federal Register of Legislation'),
  ('ato.gov.au',                    'Australian Taxation Office'),
  ('austlii.edu.au',                'AustLII'),
  ('hcourt.gov.au',                 'High Court of Australia'),
  ('fedcourt.gov.au',               'Federal Court of Australia'),
  ('art.gov.au',                    'Administrative Review Tribunal'),
  ('aat.gov.au',                    'Administrative Appeals Tribunal'),
  ('asic.gov.au',                   'ASIC'),
  ('apra.gov.au',                   'APRA'),
  ('austrac.gov.au',                'AUSTRAC'),
  ('treasury.gov.au',               'Treasury'),
  ('supremecourt.vic.gov.au',       'Supreme Court of Victoria'),
  ('supremecourt.nsw.gov.au',       'Supreme Court of New South Wales'),
  ('legislation.vic.gov.au',        'Victorian Legislation'),
  ('legislation.nsw.gov.au',        'NSW Legislation')
ON CONFLICT (host) DO NOTHING;

-- The host of a URL, if it is on the list: exactly, or as a subdomain.
CREATE OR REPLACE FUNCTION client_law_source_host(p_url TEXT)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = public
AS $$
  SELECT h.host
  FROM client_law_source_hosts h
  WHERE url_host(p_url) IS NOT NULL
    AND (url_host(p_url) = h.host OR url_host(p_url) LIKE '%.' || h.host)
  ORDER BY length(h.host) DESC
  LIMIT 1;
$$;


-- ------------------------------------------------------------
-- client_law_entries
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS client_law_entries (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  slug                 TEXT NOT NULL UNIQUE
                       CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  kind                 TEXT NOT NULL CHECK (kind IN ('legislation', 'ruling', 'case')),

  -- The name a reader knows it by: 'Sole purpose test', or a case's
  -- short name. The formal citation is beside it.
  title                TEXT NOT NULL,
  -- As the Australian Guide to Legal Citation writes it:
  -- 'Superannuation Industry (Supervision) Act 1993 (Cth) s 62',
  -- '[2026] HCA 21', 'TD 2014/26'.
  citation             TEXT NOT NULL,
  -- Who made it: 'High Court of Australia', 'Australian Taxation Office',
  -- 'Parliament of Australia'.
  authority            TEXT NOT NULL,
  -- Decided, issued or assented to.
  dated_on             DATE,

  -- One sentence. Shown on the index, on the Brief's chips' targets
  -- and in a cited pack's table.
  summary              TEXT NOT NULL,
  body                 TEXT NOT NULL DEFAULT '',   -- markdown: what it decided or provides
  still_open           TEXT NOT NULL DEFAULT '',   -- markdown: what it leaves undecided

  standing             TEXT NOT NULL,
  standing_note        TEXT,
  standing_checked_at  TIMESTAMPTZ,
  standing_check_due   DATE,

  -- Legislation only: the compilation that was checked, and the date
  -- a section not yet in force commences.
  compilation          TEXT,
  in_force_from        DATE,

  -- [{"on": "2026-06-17", "note": "High Court allowed ASIC's appeal"}], oldest first.
  history              JSONB NOT NULL DEFAULT '[]'::jsonb
                       CHECK (jsonb_typeof(history) = 'array'),

  -- Which edition sees it. Most of the law applies to both readers;
  -- the SIS Act is for trustees, a corporate disclosure case for boards.
  client_type          TEXT NOT NULL DEFAULT 'both'
                       CHECK (client_type IN ('corporate', 'smsf', 'both')),

  -- Words that link a headline or the Report to this entry, matched as
  -- the glossary matches its aliases.
  aliases              TEXT[] NOT NULL DEFAULT '{}',
  related_slugs        TEXT[] NOT NULL DEFAULT '{}',

  status               TEXT NOT NULL DEFAULT 'draft'
                       CHECK (status IN ('draft', 'lex_review', 'published', 'archived')),

  last_reviewed_at     TIMESTAMPTZ,
  review_due_date      DATE,
  lex_reviewed_at      TIMESTAMPTZ,
  lex_reviewed_by      UUID REFERENCES team_members(id),
  lex_notes            TEXT,

  created_by           UUID REFERENCES team_members(id),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  -- A standing that fits the kind. Legislation is in force, not yet in
  -- force, or repealed; a ruling or a case is current, under appeal,
  -- overturned, withdrawn or superseded.
  CONSTRAINT client_law_entries_standing_fits_kind CHECK (
    (kind = 'legislation' AND standing IN ('in_force', 'not_yet_in_force', 'repealed'))
    OR (kind IN ('ruling', 'case')
        AND standing IN ('current', 'under_appeal', 'overturned', 'withdrawn', 'superseded'))
  ),

  -- Nothing reaches a subscriber without a named Lex review and a dated
  -- standing check.
  CONSTRAINT client_law_published_requires_review CHECK (
    status <> 'published'
    OR (lex_reviewed_at IS NOT NULL
        AND lex_reviewed_by IS NOT NULL
        AND last_reviewed_at IS NOT NULL
        AND standing_checked_at IS NOT NULL)
  )
);

DROP TRIGGER IF EXISTS client_law_entries_updated_at ON client_law_entries;
CREATE TRIGGER client_law_entries_updated_at
  BEFORE UPDATE ON client_law_entries
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

COMMENT ON TABLE client_law_entries IS
  'The /law reference layer: legislation, rulings and cases, each with its standing. Published through the Lex queue on /compliance, like client_glossary_entries.';


-- ------------------------------------------------------------
-- client_law_sources
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS client_law_sources (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id     UUID NOT NULL REFERENCES client_law_entries(id) ON DELETE CASCADE,

  title        TEXT NOT NULL,      -- as the source titles it
  url          TEXT NOT NULL CHECK (url ~* '^https://'),
  source_name  TEXT NOT NULL,      -- 'High Court of Australia', 'ASIC'

  -- The decision, ruling or legislation itself, as against a release or
  -- a summary about it. An entry publishes only with one.
  is_primary   BOOLEAN NOT NULL DEFAULT FALSE,

  -- Set by the gate: the listed host the URL matched.
  host         TEXT REFERENCES client_law_source_hosts(host),

  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (entry_id, url)
);

CREATE INDEX IF NOT EXISTS idx_client_law_sources_entry ON client_law_sources (entry_id);

DROP TRIGGER IF EXISTS client_law_sources_updated_at ON client_law_sources;
CREATE TRIGGER client_law_sources_updated_at
  BEFORE UPDATE ON client_law_sources
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- The gate. A source link is accepted only on a listed host, and the
-- host it matched is recorded beside it.
CREATE OR REPLACE FUNCTION client_law_sources_enforce_gate()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_host TEXT := client_law_source_host(NEW.url);
BEGIN
  IF v_host IS NULL THEN
    RAISE EXCEPTION 'client_law_sources: % is not a listed primary or official source', coalesce(url_host(NEW.url), NEW.url);
  END IF;

  NEW.host := v_host;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS client_law_sources_gate ON client_law_sources;
CREATE TRIGGER client_law_sources_gate
  BEFORE INSERT OR UPDATE ON client_law_sources
  FOR EACH ROW EXECUTE FUNCTION client_law_sources_enforce_gate();

COMMENT ON TABLE client_law_sources IS
  'Source links on /law entries. Each must be on a host in client_law_source_hosts (client_law_sources_gate); an entry needs one primary source to publish.';

-- An entry publishes only with a primary source on it.
CREATE OR REPLACE FUNCTION client_law_entries_enforce_publish()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'published'
     AND NOT EXISTS (
       SELECT 1 FROM client_law_sources s
       WHERE s.entry_id = NEW.id AND s.is_primary
     ) THEN
    RAISE EXCEPTION 'client_law_entries: % needs a primary source before it is published', NEW.slug;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS client_law_entries_publish_gate ON client_law_entries;
CREATE TRIGGER client_law_entries_publish_gate
  BEFORE INSERT OR UPDATE ON client_law_entries
  FOR EACH ROW EXECUTE FUNCTION client_law_entries_enforce_publish();


-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------

ALTER TABLE client_law_source_hosts ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_law_entries      ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_law_sources      ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_law_source_hosts_team" ON client_law_source_hosts;
CREATE POLICY "client_law_source_hosts_team" ON client_law_source_hosts
  FOR ALL USING (is_team_member());

DROP POLICY IF EXISTS "client_law_entries_team" ON client_law_entries;
CREATE POLICY "client_law_entries_team" ON client_law_entries
  FOR ALL USING (is_team_member());

DROP POLICY IF EXISTS "client_law_sources_team" ON client_law_sources;
CREATE POLICY "client_law_sources_team" ON client_law_sources
  FOR ALL USING (is_team_member());

-- A subscriber reads published entries for their own edition.
DROP POLICY IF EXISTS "client_law_entries_client_read" ON client_law_entries;
CREATE POLICY "client_law_entries_client_read" ON client_law_entries
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND status = 'published'
    AND (client_type = 'both' OR client_type = current_client_type())
  );

DROP POLICY IF EXISTS "client_law_sources_client_read" ON client_law_sources;
CREATE POLICY "client_law_sources_client_read" ON client_law_sources
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM client_law_entries e
      WHERE e.id = client_law_sources.entry_id
        AND e.status = 'published'
        AND (e.client_type = 'both' OR e.client_type = current_client_type())
    )
  );


-- ------------------------------------------------------------
-- Starter entries
-- ------------------------------------------------------------
-- Drafts, for a founder to read against the source and Lex to review
-- on /compliance. Each source below was opened on 27 Dec 2026.
-- General information about what the law provides or a decision
-- found, never what to do about it.

INSERT INTO client_law_entries (
  slug, kind, title, citation, authority, dated_on, summary, body, still_open,
  standing, standing_note, compilation, history, client_type, aliases
)
VALUES
(
  'asic-v-web3-ventures-high-court', 'case',
  'ASIC v Web3 Ventures (Block Earner)',
  'Australian Securities and Investments Commission v Web3 Ventures Pty Ltd [2026] HCA 21',
  'High Court of Australia', DATE '2026-06-17',
  'A fixed-yield product built on digital assets was a financial product, so its issuer needed an Australian financial services licence.',
  E'All seven judges found that Earner, a product that paid a fixed yield on digital assets, was a financial product. Block Earner, the trading name of Web3 Ventures Pty Ltd, therefore needed an Australian financial services licence to offer it.\n\nThe court found Earner was a facility through which investors made a financial investment, and that it was also a derivative, because its returns moved with the value of the digital asset and with exchange rates. It looked at how the product worked under its contract and in operation. Its name and marketing did not decide the question.',
  E'The penalty. ASIC''s appeal against the Federal Court''s penalty judgment returned to the Full Federal Court, which heard it on 19 November 2026 and reserved its judgment.\n\nThe case is about a product offered to the public. It does not deal with an organisation holding bitcoin for itself.',
  'current',
  'Reverses the Full Federal Court''s decision of 22 April 2025.',
  NULL,
  '[{"on": "2025-04-22", "note": "Full Federal Court found no unlicensed conduct"}, {"on": "2026-06-17", "note": "High Court allowed ASIC''s appeal, 7 to 0"}]'::jsonb,
  'both',
  ARRAY['Block Earner', 'Web3 Ventures', 'Earner']
),
(
  'sis-act-s62-sole-purpose-test', 'legislation',
  'Sole purpose test',
  'Superannuation Industry (Supervision) Act 1993 (Cth) s 62',
  'Parliament of Australia', DATE '1993-11-30',
  'The trustee of a regulated superannuation fund must maintain it only for the core purposes the section lists, or for those and the ancillary purposes it allows.',
  E'The core purposes centre on providing benefits to members when they retire or reach a set age, and to their dependants if they die. The ancillary purposes add some other benefits, such as on a member''s ill health or when their employment ends.\n\nThe ATO regulates self-managed super funds, and the section applies to them as to every regulated fund.',
  '',
  'in_force',
  NULL,
  'Compilation No. 129, 30 June 2026',
  '[]'::jsonb,
  'smsf',
  ARRAY['sole purpose test']
)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO client_law_sources (entry_id, title, url, source_name, is_primary, sort_order)
SELECT e.id, s.title, s.url, s.source_name, s.is_primary, s.sort_order
FROM (VALUES
  ('asic-v-web3-ventures-high-court',
     'Australian Securities and Investments Commission v Web3 Ventures Pty Ltd [2026] HCA 21',
     'https://www.hcourt.gov.au/sites/default/files/eresources/2026-06-17/HCA/Australian%20Securities%20and%20Investments%20Commission%20v%20Web3%20Ventures%20Pty%20Ltd%20%28S136-2025%29%20%5B2026%5D%20HCA%2021.pdf',
     'High Court of Australia', TRUE, 0),
  ('asic-v-web3-ventures-high-court',
     '26-124MR ASIC successful in High Court Block Earner appeal',
     'https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2026-releases/26-124mr-asic-successful-in-high-court-block-earner-appeal',
     'ASIC', FALSE, 1),
  ('sis-act-s62-sole-purpose-test',
     'Superannuation Industry (Supervision) Act 1993, Compilation No. 129',
     'https://www.legislation.gov.au/C2004A04633/2026-06-30/2026-06-30/text/original/pdf/1',
     'Federal Register of Legislation', TRUE, 0)
) AS s(slug, title, url, source_name, is_primary, sort_order)
JOIN client_law_entries e ON e.slug = s.slug
ON CONFLICT (entry_id, url) DO NOTHING;


-- ------------------------------------------------------------
-- Usage counts: law and rulings is a section
-- ------------------------------------------------------------
-- Every route an edition can show is a section a visit is counted
-- against (CLIENT_SECTIONS in packages/data; apps/client/lib/usage.test.ts
-- reads this list back from the newest migration that sets it). It sits
-- in Reference, so its visits count as reference days.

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
    'law',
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
      ('reference', 'editions', 'indicators', 'signals', 'register', 'library', 'glossary', 'law'))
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
