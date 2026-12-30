-- ============================================================
-- CLIENT REPORTS
-- Reports and papers in Minute: the Brief's Reports section, /reports
-- and a page for each report
-- ============================================================
-- Depends on: 20261227120000_client_glossary.sql and
-- 20261227200000_client_law.sql (the Lex review columns this copies,
-- and the section list this extends), and the reports table that report
-- watch fills.
--
-- Report watch keeps every report it collects in `reports`, team-only.
-- This table is what a subscriber reads: one row per report a founder
-- published, with BTS's own one-line summary and key points and a link
-- to the publisher's page. Minute never serves BTS's stored copy of a
-- report: the file is the publisher's work, and handing it to paying
-- subscribers would be redistributing it. So there is no file column
-- here, and source_url is the publisher's address.
--
-- Rows are drafted by the reportDraft step at the end of a report watch
-- run (Charlie writes, Lex checks) and wait as 'lex_review' in the same
-- /compliance queue as library and glossary entries.
--
-- The gate: a row can only be published for a report whose licence is
-- 'quotable' and which no newer version has replaced. Checked by a
-- trigger, so application code cannot skip it.
-- ============================================================


CREATE TABLE IF NOT EXISTS client_reports (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- The stored report this describes. SET NULL so the row, which is what
  -- a subscriber may already have cited, outlives a deleted report.
  report_id         UUID UNIQUE REFERENCES reports(id) ON DELETE SET NULL,

  slug              TEXT NOT NULL UNIQUE
                    CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title             TEXT NOT NULL,          -- as its publisher titled it
  publisher_name    TEXT NOT NULL,          -- 'Bank for International Settlements'
  -- What the publisher calls it, for the line under the title:
  -- 'Quarterly review', 'FEDS Note', 'Research discussion paper'.
  report_kind       TEXT NOT NULL DEFAULT 'Report',
  published_on      DATE,                   -- the publisher's date, when known
  source_url        TEXT NOT NULL CHECK (source_url ~* '^https://'),
  file_format       TEXT NOT NULL CHECK (file_format IN ('pdf', 'html')),
  page_count        INTEGER CHECK (page_count IS NULL OR page_count > 0),

  -- BTS's words, reviewed by Lex. What the report says, never what a
  -- reader should do about it.
  summary           TEXT NOT NULL,
  key_points        TEXT[] NOT NULL DEFAULT '{}',

  status            TEXT NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'lex_review', 'published', 'archived')),
  -- Set when the row is first published. "Latest" and "New" both read it.
  published_at      TIMESTAMPTZ,

  last_reviewed_at  TIMESTAMPTZ,
  review_due_date   DATE,
  lex_reviewed_at   TIMESTAMPTZ,
  lex_reviewed_by   UUID REFERENCES team_members(id),
  lex_notes         TEXT,

  -- What the draft step saw, for the /compliance queue. Team-only reading.
  lex_verdict       JSONB,
  copy_flags        JSONB,

  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT client_reports_published_requires_lex_review CHECK (
    status <> 'published'
    OR (lex_reviewed_at IS NOT NULL
        AND lex_reviewed_by IS NOT NULL
        AND last_reviewed_at IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_client_reports_published
  ON client_reports (published_at DESC) WHERE status = 'published';

DROP TRIGGER IF EXISTS client_reports_updated_at ON client_reports;
CREATE TRIGGER client_reports_updated_at
  BEFORE UPDATE ON client_reports
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

COMMENT ON TABLE client_reports IS
  'Reports in Minute: BTS''s summary and key points of a quotable report, linked to the publisher''s page. Published through the Lex queue on /compliance. Never carries a file.';


-- ------------------------------------------------------------
-- The gate
-- ------------------------------------------------------------
-- Publishing needs a quotable, current report behind the row. Stamps
-- published_at the first time, so a later re-review does not make an
-- old report look new.
CREATE OR REPLACE FUNCTION client_reports_enforce_gate()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status <> 'published' THEN
    RETURN NEW;
  END IF;

  IF NEW.report_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM reports r
    WHERE r.id = NEW.report_id
      AND r.redistribution = 'quotable'
      AND r.superseded_at IS NULL
  ) THEN
    RAISE EXCEPTION 'client_reports: % is not a quotable, current report', NEW.slug;
  END IF;

  IF NEW.published_at IS NULL THEN
    NEW.published_at := NOW();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS client_reports_gate ON client_reports;
CREATE TRIGGER client_reports_gate
  BEFORE INSERT OR UPDATE ON client_reports
  FOR EACH ROW EXECUTE FUNCTION client_reports_enforce_gate();


-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------

ALTER TABLE client_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_reports_team" ON client_reports;
CREATE POLICY "client_reports_team" ON client_reports
  FOR ALL USING (is_team_member());

-- Both editions read the same reports.
DROP POLICY IF EXISTS "client_reports_client_read" ON client_reports;
CREATE POLICY "client_reports_client_read" ON client_reports
  FOR SELECT USING (
    current_client_account_id() IS NOT NULL
    AND status = 'published'
  );

-- ------------------------------------------------------------
-- Usage counts: reports are a section
-- ------------------------------------------------------------
-- Every route an edition can show is a section a visit is counted
-- against (CLIENT_SECTIONS in packages/data; apps/client/lib/usage.test.ts
-- reads this list back from the newest migration that sets it). Reports
-- sit in Reference, so their visits count as reference days.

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
    'reports',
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
      ('reference', 'editions', 'indicators', 'signals', 'register', 'library', 'glossary', 'law', 'reports'))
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
