-- ============================================================
-- brief_headline_rerun_requests: "Run Lex again" on /news/daily
-- ============================================================
-- When the model provider is out of credit, the morning's Brief headlines run
-- keeps only the editor's picks, unchecked, and waits. Once credit is topped
-- up, a founder presses "Run Lex again": HQ INSERTs a row here (status
-- 'pending'), and the agents-side briefHeadlinesRerunListener claims it via
-- Realtime (pending → working), redoes the pending edition from the editor's
-- picks, and resolves it to 'done' or 'failed' with a readable error. Same
-- web → DB → agents pattern as content_image_requests.
--
-- Team only. The row is kept after it resolves, as the record of who asked.
-- ============================================================

CREATE TABLE IF NOT EXISTS brief_headline_rerun_requests (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  edition_id    UUID        NOT NULL REFERENCES brief_headline_editions(id) ON DELETE CASCADE,
  status        TEXT        NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending', 'working', 'done', 'failed')),
  error         TEXT,
  requested_by  UUID        REFERENCES team_members(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at  TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_brief_headline_rerun_requests_edition
  ON brief_headline_rerun_requests(edition_id, created_at DESC);
-- One open request an edition, so a second press can't run Lex twice.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_brief_headline_rerun_requests_open
  ON brief_headline_rerun_requests(edition_id)
  WHERE status IN ('pending', 'working');

CREATE OR REPLACE TRIGGER brief_headline_rerun_requests_updated_at
  BEFORE UPDATE ON brief_headline_rerun_requests
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

ALTER TABLE brief_headline_rerun_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "brief_headline_rerun_requests_team" ON brief_headline_rerun_requests;
CREATE POLICY "brief_headline_rerun_requests_team" ON brief_headline_rerun_requests
  FOR ALL USING (is_team_member());

-- ── Realtime for the listener ────────────────────────────────────────────────

ALTER TABLE brief_headline_rerun_requests REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE brief_headline_rerun_requests;
EXCEPTION WHEN duplicate_object THEN
  NULL; -- already in publication, nothing to do
END;
$$;
