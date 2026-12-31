-- ============================================================
-- PUBLISH A TEMPLATE VERSION
-- ============================================================
-- Depends on: 20260911020000_client_tables.sql,
--             20260912050000_frozen_bodies.sql
--
-- `idx_prepare_templates_one_active` allows one active version per
-- slug. Recording a review on version 1.1 of a template whose 1.0 is
-- live therefore failed with a unique violation, and HQ had no way to
-- retire 1.0, so a corrected template could never go live.
--
-- This does what activate_compliance_document does for documents:
-- supersede the incumbent, then activate the reviewed version with
-- its Lex review, as two statements in one transaction. Two, because
-- the partial unique index is maintained per row, so a single CASE
-- update passes or fails on physical row order (see that migration's
-- header). One transaction, because the state in between is a
-- template with no live version, which takes it out of /prepare.
--
-- The superseded row keeps its body and version (the freeze trigger
-- forbids changing either), so prepare_generations rows built from it
-- still point at the wording they were built from.
--
-- SECURITY INVOKER (the default). prepare_templates' RLS already
-- limits writes to team members, so a subscriber's session can call
-- this and change nothing.
-- ============================================================

CREATE OR REPLACE FUNCTION publish_template_version(
  p_id         UUID,
  p_notes      TEXT,
  p_review_due DATE
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_slug   TEXT;
  v_status TEXT;
BEGIN
  SELECT slug, status INTO v_slug, v_status
    FROM prepare_templates
   WHERE id = p_id;

  IF v_slug IS NULL THEN
    -- Also what a caller sees when RLS hides the row.
    RAISE EXCEPTION 'No template with id %', p_id
      USING ERRCODE = 'no_data_found';
  END IF;

  IF v_status NOT IN ('draft', 'under_review', 'lex_review', 'approved') THEN
    RAISE EXCEPTION 'Template % is %, not waiting for review', p_id, v_status
      USING ERRCODE = 'check_violation';
  END IF;

  IF coalesce(btrim(p_notes), '') = '' THEN
    RAISE EXCEPTION 'A review needs a note saying what was reviewed'
      USING ERRCODE = 'check_violation';
  END IF;

  UPDATE prepare_templates
     SET status = 'superseded'
   WHERE slug = v_slug
     AND status = 'active'
     AND id <> p_id;

  UPDATE prepare_templates
     SET status          = 'active',
         lex_reviewed_at = NOW(),
         lex_reviewed_by = auth.uid(),
         lex_notes       = btrim(p_notes),
         review_due_date = p_review_due
   WHERE id = p_id;
END;
$$;

REVOKE ALL ON FUNCTION publish_template_version(UUID, TEXT, DATE) FROM PUBLIC;
REVOKE ALL ON FUNCTION publish_template_version(UUID, TEXT, DATE) FROM anon;
GRANT EXECUTE ON FUNCTION publish_template_version(UUID, TEXT, DATE) TO authenticated;

COMMENT ON FUNCTION publish_template_version(UUID, TEXT, DATE) IS
  'Records a Lex review on a template version and makes it the live one: supersedes the active version with the same slug, then activates this one, in one transaction.';


-- ------------------------------------------------------------
-- Verification
-- ------------------------------------------------------------
-- With 1.0 active and 1.1 draft for the same slug, as a team member:
--   SELECT publish_template_version('<1.1 id>', 'Read in full.', '2027-12-31');
--   SELECT version, status FROM prepare_templates WHERE slug = '<slug>';
-- → 1.0 superseded, 1.1 active, exactly one active row.
--
-- Should raise no_data_found:
--   SELECT publish_template_version(gen_random_uuid(), 'x', '2027-12-31');
-- ------------------------------------------------------------
