-- The Treasury Note: send from HQ.
--
-- HQ's newsletter review can now send a test of the Mailjet draft, schedule
-- the campaign or send it, each on a director's own press (apps/web
-- app/actions/newsletterMailjet.ts). These columns record what was done, so
-- the review pane can say where the issue stands and stop showing it a day
-- after it went out. Mailjet stays the source of truth for the campaign
-- itself; HQ reads it live before every write. All nullable, so earlier runs
-- are unaffected.

ALTER TABLE newsletter_runs
  ADD COLUMN IF NOT EXISTS mailjet_test_sent_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mailjet_test_recipients TEXT[],
  ADD COLUMN IF NOT EXISTS mailjet_scheduled_for   TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mailjet_sent_at         TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mailjet_sent_by         UUID,
  ADD COLUMN IF NOT EXISTS mailjet_recipient_count INT;

COMMENT ON COLUMN newsletter_runs.mailjet_draft_id IS
  'Mailjet campaign draft id once the saved issue was handed off. Sent, tested or scheduled only by a director''s press in HQ''s newsletter review, or by hand in Mailjet.';
COMMENT ON COLUMN newsletter_runs.mailjet_test_sent_at IS
  'When HQ last sent a test of the Mailjet draft, to mailjet_test_recipients only.';
COMMENT ON COLUMN newsletter_runs.mailjet_scheduled_for IS
  'When the campaign is scheduled to go to its list, as set from HQ. Null when not scheduled or the schedule was cancelled.';
COMMENT ON COLUMN newsletter_runs.mailjet_sent_at IS
  'When a director sent (or a schedule set from HQ was due to send) the campaign to its list.';
COMMENT ON COLUMN newsletter_runs.mailjet_sent_by IS
  'auth.users id of the director who pressed Send or Schedule.';
COMMENT ON COLUMN newsletter_runs.mailjet_recipient_count IS
  'Subscribers on the list when the send or schedule was confirmed, as shown in HQ.';
