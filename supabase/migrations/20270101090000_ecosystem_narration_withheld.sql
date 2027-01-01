-- ============================================================
-- ecosystem_changes: remember a withheld narration
-- ============================================================
-- Enrichment sweeps every change with no summary. A change whose sentence the
-- narration lint withheld kept a NULL summary, so the hourly scan narrated it
-- again (two model calls) and classified it again (one more) every run, for the
-- same answer: nunchuk-desktop 2.9.4 was withheld 24 times on 31 Dec 2026.
--
-- The sweep now skips a change stamped here. The release-notes backfill clears
-- the stamp when it gives a change a fuller payload, so that change gets
-- another try. A change whose model call failed outright is not stamped and is
-- still retried.
-- ============================================================

ALTER TABLE ecosystem_changes
  ADD COLUMN IF NOT EXISTS narration_withheld_at TIMESTAMPTZ;

COMMENT ON COLUMN ecosystem_changes.narration_withheld_at IS
  'When the narration lint withheld this change''s summary. Enrichment skips stamped changes; the release-notes backfill clears it.';

-- The sweep's index, narrowed to what the sweep now reads.
DROP INDEX IF EXISTS idx_changes_unenriched;
CREATE INDEX IF NOT EXISTS idx_changes_unenriched
  ON ecosystem_changes(detected_at)
  WHERE summary IS NULL AND narration_withheld_at IS NULL;
