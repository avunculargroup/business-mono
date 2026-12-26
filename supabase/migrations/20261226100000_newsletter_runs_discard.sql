-- Discarding a newsletter issue from HQ.
--
-- HQ's newsletter review can now discard an issue a director doesn't want
-- (app/actions/newsletter.ts, discardNewsletterRun). An issue waiting at a
-- review step also moves to 'cancelled', so the gate listener never resumes
-- it. A failed run, or an issue already in Mailjet but not sent or scheduled,
-- keeps its status and is only hidden: its Mailjet draft stays in Mailjet.
-- HQ hides every row with discarded_at set. Both columns nullable.

ALTER TABLE newsletter_runs
  ADD COLUMN IF NOT EXISTS discarded_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS discarded_by UUID;

COMMENT ON COLUMN newsletter_runs.discarded_at IS
  'When a director discarded the issue in HQ. HQ hides discarded runs.';
COMMENT ON COLUMN newsletter_runs.discarded_by IS
  'auth.users id of the director who discarded the issue.';
