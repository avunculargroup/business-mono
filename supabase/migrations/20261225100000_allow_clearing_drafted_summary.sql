-- ============================================================
-- CORPORATE HOLDINGS — a drafted summary can be cleared as it stands
--
-- 20261006000000 refused clearance while client_summary still matched the
-- ingest's draft word for word, so a person had to have edited the model's
-- text before a subscriber read it. In practice it blocked making a record
-- visible whenever the draft was already right: the only way through was a
-- token edit, which proves nothing about whether the text was read.
--
-- Clearing is still an act of authorship. client_clearance_needs_review
-- requires an internal record with a non-blank summary, client_cleared_by and
-- client_cleared_at record who cleared it and when, and the draft itself is
-- still filtered for prohibited words and restricted metrics before it is
-- stored. The draft table stays team-only.
-- ============================================================

DROP TRIGGER IF EXISTS research_companies_refuse_unedited_draft ON research_companies;
DROP FUNCTION IF EXISTS refuse_unedited_summary_draft();

COMMENT ON TABLE research_summary_drafts IS
  'A model-drafted client_summary for a person to read, edit if needed, and clear. Team-only, never shown to a subscriber until cleared into client_summary.';
