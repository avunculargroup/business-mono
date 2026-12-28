-- ============================================================
-- CLIENT LIBRARY BRIEFS
-- The drafting queue behind /library
-- ============================================================
-- Depends on: 20260911050000_client_library.sql
--
-- The launch plan (Phase 1) takes the Library from 8 entries to about
-- 30: Charlie drafts from curated sources, Lex classifies, and a founder
-- clears each entry from a review queue. Until now the only way to add an
-- entry was to type it into /compliance by hand.
--
-- A brief is one planned entry: the section it goes in, a working title,
-- what to cover, and the sources to draft from. A founder writes it on
-- /compliance, which INSERTs a row here (status 'pending'). The agents
-- server's libraryBriefListener claims it over Realtime (pending ->
-- drafting), reads each source, has Charlie draft from those sources
-- alone, runs the copy check and Lex, and writes the draft to
-- client_library_entries as 'lex_review'. Same web -> DB -> agents
-- pattern as library_questions.
--
-- Nothing here publishes. The draft waits in the /compliance queue, and
-- published_requires_lex_review still makes a named founder's review the
-- precondition of publication.
--
-- The brief is kept after it resolves: it records who asked for what,
-- from which sources.
-- ============================================================


-- ------------------------------------------------------------
-- client_library_briefs
-- ------------------------------------------------------------

CREATE TABLE IF NOT EXISTS client_library_briefs (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id    UUID NOT NULL REFERENCES client_library_sections(id) ON DELETE CASCADE,

  -- A working title. Charlie may reword it; the founder has the last word.
  title         TEXT NOT NULL CHECK (length(btrim(title)) > 0),
  -- What the entry should cover, in the founder's words.
  scope         TEXT NOT NULL CHECK (length(btrim(scope)) > 0),

  -- The curated sources. Charlie drafts from what these pages say and
  -- nothing else, so a brief without one is not a brief.
  source_urls   TEXT[] NOT NULL
                CHECK (cardinality(source_urls) BETWEEN 1 AND 8),

  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'drafting', 'drafted', 'failed')),
  error         TEXT,

  -- The draft this brief produced, once it has.
  entry_id      UUID REFERENCES client_library_entries(id) ON DELETE SET NULL,

  requested_by  UUID REFERENCES team_members(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ
);

-- Every source is a full https address. A plain-text "source" would give
-- Charlie nothing to read and the reviewer nothing to check.
CREATE OR REPLACE FUNCTION client_library_briefs_urls_are_https(urls TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT COALESCE(bool_and(u ~* '^https://[^\s/]+\.[^\s]+$'), false)
  FROM unnest(urls) AS u;
$$;

REVOKE EXECUTE ON FUNCTION client_library_briefs_urls_are_https(TEXT[]) FROM anon;

ALTER TABLE client_library_briefs DROP CONSTRAINT IF EXISTS client_library_briefs_https_sources;
ALTER TABLE client_library_briefs ADD CONSTRAINT client_library_briefs_https_sources
  CHECK (client_library_briefs_urls_are_https(source_urls));

CREATE INDEX IF NOT EXISTS idx_client_library_briefs_section ON client_library_briefs (section_id);
CREATE INDEX IF NOT EXISTS idx_client_library_briefs_open
  ON client_library_briefs (status)
  WHERE status IN ('pending', 'drafting');

DROP TRIGGER IF EXISTS client_library_briefs_updated_at ON client_library_briefs;
CREATE TRIGGER client_library_briefs_updated_at
  BEFORE UPDATE ON client_library_briefs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

COMMENT ON TABLE client_library_briefs IS
  'The Library drafting queue: one planned entry with its sources. libraryBriefListener drafts it into client_library_entries as lex_review. Nothing here publishes.';


-- ------------------------------------------------------------
-- What the reviewer sees beside a drafted entry
-- ------------------------------------------------------------
-- Kept on the entry, so the queue reads one row. All three are null on
-- an entry a founder typed in by hand.

ALTER TABLE client_library_entries
  ADD COLUMN IF NOT EXISTS brief_id UUID REFERENCES client_library_briefs(id) ON DELETE SET NULL,
  -- Lex's advice-risk verdict on the draft as Charlie wrote it:
  -- { passes, flags: [{ quote, issue }], rationale, suggested_rewrite }.
  ADD COLUMN IF NOT EXISTS lex_verdict JSONB,
  -- The copy check: [{ rule, match }], from the copy lint and the
  -- words-to-avoid list in naming.md. Advisory, like Lex.
  ADD COLUMN IF NOT EXISTS copy_flags JSONB,
  -- Each source as it was read: [{ url, title, read }]. A source that
  -- could not be read is recorded rather than dropped.
  ADD COLUMN IF NOT EXISTS draft_sources JSONB;

COMMENT ON COLUMN client_library_entries.lex_verdict IS
  'Lex''s verdict on the draft Charlie wrote. Advisory: the founder''s review on /compliance is the gate.';


-- ------------------------------------------------------------
-- RLS
-- ------------------------------------------------------------
-- Team only. A subscriber has no business with the drafting queue.

ALTER TABLE client_library_briefs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_library_briefs_team" ON client_library_briefs;
CREATE POLICY "client_library_briefs_team" ON client_library_briefs
  FOR ALL USING (is_team_member());


-- ------------------------------------------------------------
-- Realtime for the listener
-- ------------------------------------------------------------

ALTER TABLE client_library_briefs REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE client_library_briefs;
EXCEPTION WHEN duplicate_object THEN
  NULL; -- already in publication
END;
$$;


-- ------------------------------------------------------------
-- Verification
-- ------------------------------------------------------------
-- Should fail with client_library_briefs_https_sources:
--   INSERT INTO client_library_briefs (section_id, title, scope, source_urls)
--   VALUES ('<a section>', 'x', 'y', ARRAY['ato.gov.au']);
-- ------------------------------------------------------------
