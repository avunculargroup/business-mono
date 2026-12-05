-- ============================================================
-- CONTENT OWNERSHIP — the trigger in 20261205100000, as assertions
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/content_ownership.sql
--
-- Runs inside one transaction and ROLLBACKs. Two throwaway founders, one
-- founder account each, a company account with no owner, and one post on
-- each plus an unassigned one. Every assertion raises on failure, so a clean
-- run ends at ROLLBACK with no error.
-- ============================================================

BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-00000000a001', 'owner-a@example.test'),
  ('00000000-0000-4000-8000-00000000a002', 'owner-b@example.test');

INSERT INTO team_members (id, full_name) VALUES
  ('00000000-0000-4000-8000-00000000a001', 'Fixture Alpha'),
  ('00000000-0000-4000-8000-00000000a002', 'Fixture Bravo');

INSERT INTO social_accounts (id, platform, account_type, display_name, team_member_id) VALUES
  ('00000000-0000-4000-8000-00000000b001', 'linkedin', 'founder', 'Alpha (LinkedIn)', '00000000-0000-4000-8000-00000000a001'),
  ('00000000-0000-4000-8000-00000000b002', 'linkedin', 'company', 'Company (LinkedIn)', NULL);

INSERT INTO content_items (id, title, type, status, body, social_account_id) VALUES
  ('00000000-0000-4000-8000-00000000c001', 'Alpha post',      'linkedin', 'draft', 'a', '00000000-0000-4000-8000-00000000b001'),
  ('00000000-0000-4000-8000-00000000c002', 'Company post',    'linkedin', 'draft', 'c', '00000000-0000-4000-8000-00000000b002'),
  ('00000000-0000-4000-8000-00000000c003', 'Unassigned post', 'blog',     'draft', 'u', NULL);

-- The narrowed lifecycle refuses the retired stages.
DO $$
BEGIN
  UPDATE content_items SET status = 'review' WHERE id = '00000000-0000-4000-8000-00000000c003';
  RAISE EXCEPTION 'FAIL: status review was accepted';
EXCEPTION WHEN check_violation THEN NULL;
END $$;

-- Bravo, signed in.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-00000000a002","role":"authenticated"}', true);

-- Bravo cannot edit, schedule or sign off Alpha's post.
DO $$
BEGIN
  UPDATE content_items SET body = 'edited by bravo' WHERE id = '00000000-0000-4000-8000-00000000c001';
  RAISE EXCEPTION 'FAIL: non-owner body edit was accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

DO $$
BEGIN
  UPDATE content_items
     SET status = 'scheduled', scheduled_for = now(),
         approved_by = '00000000-0000-4000-8000-00000000a002', approved_at = now()
   WHERE id = '00000000-0000-4000-8000-00000000c001';
  RAISE EXCEPTION 'FAIL: non-owner schedule was accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

DO $$
BEGIN
  UPDATE content_items SET social_account_id = NULL WHERE id = '00000000-0000-4000-8000-00000000c001';
  RAISE EXCEPTION 'FAIL: non-owner account change was accepted';
EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;

-- A column nobody signs off on (the compliance verdict) still passes.
UPDATE content_items SET compliance_status = 'pending' WHERE id = '00000000-0000-4000-8000-00000000c001';

-- Bravo can edit and schedule the company post and the unassigned one.
UPDATE content_items SET body = 'company, by bravo' WHERE id = '00000000-0000-4000-8000-00000000c002';
UPDATE content_items
   SET status = 'scheduled', scheduled_for = now(),
       approved_by = '00000000-0000-4000-8000-00000000a002', approved_at = now()
 WHERE id = '00000000-0000-4000-8000-00000000c002';
UPDATE content_items SET body = 'unassigned, by bravo' WHERE id = '00000000-0000-4000-8000-00000000c003';

-- Alpha, signed in, can change their own post.
SELECT set_config('request.jwt.claims',
  '{"sub":"00000000-0000-4000-8000-00000000a001","role":"authenticated"}', true);
UPDATE content_items SET body = 'edited by alpha' WHERE id = '00000000-0000-4000-8000-00000000c001';

-- Agents and the service role: no auth.uid(), no gate.
RESET ROLE;
SELECT set_config('request.jwt.claims', '', true);
UPDATE content_items SET body = 'edited by an agent' WHERE id = '00000000-0000-4000-8000-00000000c001';

DO $$
BEGIN
  IF (SELECT body FROM content_items WHERE id = '00000000-0000-4000-8000-00000000c001') <> 'edited by an agent' THEN
    RAISE EXCEPTION 'FAIL: the owner and agent edits did not land';
  END IF;
  IF (SELECT approved_by FROM content_items WHERE id = '00000000-0000-4000-8000-00000000c002')
     <> '00000000-0000-4000-8000-00000000a002' THEN
    RAISE EXCEPTION 'FAIL: the company post was not signed off by whoever scheduled it';
  END IF;
END $$;

ROLLBACK;
