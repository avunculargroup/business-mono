-- ============================================================
-- Minute feedback, from taps
-- ============================================================
-- Subscribers can say whether a section of the Brief, or the Brief as a
-- whole, was useful, report a problem with Minute and name what they
-- would like covered next. Every one of those is a tap on a fixed
-- choice. There is still no column a sentence could land in, so section
-- 3 of the Service Statement ("Minute has no facility for you to tell
-- us") stays true. Anything said in words goes by email, outside Minute.
--
-- This is the app's fourth write. ClientWriteRepository asks that a
-- fourth be the moment to check the not-advice boundary is still
-- architectural. It is: every value a subscriber controls is checked
-- against a closed list below, and `reasons` is an array of members of
-- one such list.
--
-- Subscribers insert their own rows and read none back. How often Minute
-- asks is decided on the device (apps/client/lib/feedback.ts), so the
-- app needs no read of this table at all.
--
-- HQ reads every row and moves `status` through new, looked_at, fixed
-- and logged (a feature idea kept for the end-of-testing review).
-- ============================================================

CREATE TABLE client_feedback (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id  UUID NOT NULL DEFAULT auth.uid()
                  REFERENCES client_users(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL
                  REFERENCES client_accounts(id) ON DELETE CASCADE,

  -- Mirrors CLIENT_FEEDBACK in packages/data/src/repositories/client.ts.
  -- apps/client/lib/feedback.test.ts reads these lists back out of this
  -- file and fails if the two disagree.
  kind            TEXT NOT NULL
                  CHECK (kind IN ('section', 'brief', 'problem', 'idea')),
  topic           TEXT NOT NULL,
  rating          TEXT,
  reasons         TEXT[] NOT NULL DEFAULT '{}',

  -- The Brief a section or Brief answer is about. BTS's own content id,
  -- so HQ can open what the subscriber was reading.
  brief_id        UUID,

  status          TEXT NOT NULL DEFAULT 'new'
                  CHECK (status IN ('new', 'looked_at', 'fixed', 'logged')),
  status_changed_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT client_feedback_shape CHECK (
    (
      kind = 'section'
      AND topic IN ('news', 'report', 'findings', 'changes', 'indicators')
      AND rating IN ('useful', 'not_quite')
      AND reasons <@ ARRAY['hard_to_follow', 'out_of_date', 'figure_looks_wrong', 'link_broken', 'too_long', 'missing_something']::TEXT[]
      AND brief_id IS NOT NULL
    )
    OR (
      kind = 'brief'
      AND topic = 'brief'
      AND rating IN ('useful', 'mixed', 'not_for_me')
      AND reasons <@ ARRAY['news', 'report', 'findings', 'changes', 'indicators']::TEXT[]
      AND brief_id IS NOT NULL
    )
    OR (
      kind = 'problem'
      AND topic IN ('page_wont_load', 'signing_in', 'export_or_print', 'figure_looks_wrong')
      AND rating IS NULL
      AND reasons = '{}'
      AND brief_id IS NULL
    )
    OR (
      kind = 'idea'
      AND topic IN ('more_library', 'more_law', 'another_template')
      AND rating IS NULL
      AND reasons = '{}'
      AND brief_id IS NULL
    )
  )
);

CREATE INDEX idx_client_feedback_created ON client_feedback(created_at DESC);
CREATE INDEX idx_client_feedback_status ON client_feedback(status);
CREATE INDEX idx_client_feedback_account ON client_feedback(account_id);

COMMENT ON TABLE client_feedback IS
  'Minute feedback from taps on fixed choices: a Brief section or the Brief rated, a problem reported, an idea picked. No text column. Subscribers insert their own rows and read none; team members read and set status.';

ALTER TABLE client_feedback ENABLE ROW LEVEL SECURITY;

CREATE POLICY "client_feedback_team" ON client_feedback
  FOR ALL USING (is_team_member());

-- Insert only, own seat, own account, and always as new: a subscriber
-- cannot mark their own report fixed. No SELECT policy for subscribers.
CREATE POLICY "client_feedback_own_insert" ON client_feedback
  FOR INSERT WITH CHECK (
    client_user_id = auth.uid()
    AND account_id = current_client_account_id()
    AND status = 'new'
    AND status_changed_at IS NULL
  );
