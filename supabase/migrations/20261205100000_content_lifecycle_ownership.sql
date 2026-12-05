-- ============================================================
-- Content lifecycle: draft until scheduled, and per-owner edit rights
--
-- 1. The lifecycle narrows to idea → draft → scheduled → published, plus
--    archived. 'review' and 'approved' were unused stages (1 row each when
--    this was written, against 590 drafts), and the web Approve button never
--    stamped approved_by, so nothing approved there could be scheduled.
--    Approval now happens when the owner schedules: the repository stamps
--    approved_by/approved_at in the same update.
--
-- 2. Only the owner of a post's social account may change it. Either founder
--    can read everything (RLS read policies are untouched); a post with no
--    account, or on an account with no owner (the company account), is
--    shared, and either founder may act on it. The web app checks the same
--    rule in every mutating action; this trigger is the structural gate, so
--    a missed check in code cannot let one founder sign off the other's post.
--
-- Spec: docs/schema-changes.md → Content lifecycle and ownership
-- ============================================================


-- ------------------------------------------------------------
-- 1. Data: review/approved → draft. approved_by/approved_at stay where they
--    are set. No other state is touched.
-- ------------------------------------------------------------
UPDATE content_items
   SET status = 'draft'
 WHERE status IN ('review', 'approved');

ALTER TABLE content_items DROP CONSTRAINT IF EXISTS content_items_status_check;
ALTER TABLE content_items
  ADD CONSTRAINT content_items_status_check
  CHECK (status IN ('idea', 'draft', 'scheduled', 'published', 'archived'));


-- ------------------------------------------------------------
-- 2. Campaign views.
--
-- v_campaign_overview: approved_count becomes scheduled_count, and pending is
-- every draft. A column rename is not something CREATE OR REPLACE VIEW can do,
-- so the view is dropped and recreated; nothing depends on it.
--
-- v_ready_to_post: a campaign variant is ready to copy out once it has left
-- Gate 3 (gate_state cleared) as a draft with a clear or overridden Lex
-- verdict. Marking it posted is the sign-off (campaigns.markVariantPosted
-- stamps approved_by), as scheduling is in the inbox. Same columns, so
-- CREATE OR REPLACE is enough.
--
-- security_invoker is stated on both, because CREATE drops it.
-- ------------------------------------------------------------
DROP VIEW IF EXISTS v_campaign_overview;
CREATE VIEW v_campaign_overview
WITH (security_invoker = true) AS
  SELECT
    c.id,
    c.name,
    c.objective,
    c.status,
    c.start_date,
    c.duration_weeks,
    (c.start_date + (c.duration_weeks * 7))                AS end_date,
    ((c.start_date + (c.duration_weeks * 7)) - CURRENT_DATE) AS days_remaining,
    COUNT(ci.id)                                           AS total_variants,
    COUNT(ci.id) FILTER (WHERE ci.status = 'published')    AS published_count,
    COUNT(ci.id) FILTER (WHERE ci.status = 'scheduled')    AS scheduled_count,
    COUNT(ci.id) FILTER (WHERE ci.status = 'draft')        AS pending_count,
    COUNT(ci.id) FILTER (WHERE ci.compliance_status = 'flagged') AS flagged_count,
    c.slug
  FROM campaigns c
  LEFT JOIN content_items ci ON ci.campaign_id = c.id
  GROUP BY c.id
  ORDER BY c.start_date DESC;

CREATE OR REPLACE VIEW v_ready_to_post
WITH (security_invoker = true) AS
  SELECT
    ci.id,
    ci.campaign_id,
    ci.title,
    ci.body,
    ci.type,
    ci.is_thread,
    ci.scheduled_for,
    sa.display_name AS account_name,
    sa.platform,
    sa.profile_url,
    cs.body         AS disclaimer_text
  FROM content_items ci
  JOIN social_accounts sa        ON sa.id = ci.social_account_id
  LEFT JOIN compliance_snippets cs ON cs.id = ci.disclaimer_snippet_id
  WHERE ci.status = 'draft'
    AND ci.campaign_id IS NOT NULL
    AND ci.gate_state IS NULL
    AND ci.compliance_status IN ('cleared', 'overridden')
  ORDER BY ci.scheduled_for ASC NULLS LAST;


-- ------------------------------------------------------------
-- 3. The ownership gate.
--
-- Fires only for a signed-in user (auth.uid() not null), so agents and the
-- service role — the publish poller, Charlie, the Lex recheck — are
-- unaffected. Fires only when a column a person signs off on changes; a
-- compliance verdict, a gate decision or an image flag written from the web
-- passes. Ownership is the OLD row's account, so a post cannot be moved onto
-- your own account to take it over.
--
-- SECURITY INVOKER: a team member can read social_accounts under RLS, and a
-- Minute subscriber cannot update content_items at all, so the function needs
-- no elevated rights.
--
-- thread_segments is not covered: the web app never updates a segment (they
-- are written by agents only), so there is no signed-in writer to gate.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION content_items_enforce_owner()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_uid   UUID := auth.uid();
  v_owner UUID;
BEGIN
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.title             IS NOT DISTINCT FROM OLD.title
     AND NEW.body          IS NOT DISTINCT FROM OLD.body
     AND NEW.status        IS NOT DISTINCT FROM OLD.status
     AND NEW.scheduled_for IS NOT DISTINCT FROM OLD.scheduled_for
     AND NEW.approved_by   IS NOT DISTINCT FROM OLD.approved_by
     AND NEW.approved_at   IS NOT DISTINCT FROM OLD.approved_at
     AND NEW.social_account_id IS NOT DISTINCT FROM OLD.social_account_id THEN
    RETURN NEW;
  END IF;

  IF OLD.social_account_id IS NOT NULL THEN
    SELECT team_member_id INTO v_owner
      FROM social_accounts
     WHERE id = OLD.social_account_id;
  END IF;

  -- Shared (no account, or an account nobody owns) or the owner: allowed.
  IF v_owner IS NULL OR v_owner = v_uid THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Only the owner of this post can change it.'
    USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION content_items_enforce_owner() IS
  'Refuses a signed-in user''s change to title, body, status, schedule, sign-off or account of a content item whose social account another team member owns. Skipped for auth.uid() IS NULL (agents, service role).';

DROP TRIGGER IF EXISTS content_items_enforce_owner ON content_items;
CREATE TRIGGER content_items_enforce_owner
  BEFORE UPDATE ON content_items
  FOR EACH ROW EXECUTE FUNCTION content_items_enforce_owner();
