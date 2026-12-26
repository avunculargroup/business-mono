-- Making a missed Mailjet draft from HQ.
--
-- A newsletter run hands its issue to Mailjet as a draft campaign when it
-- completes. If that hand-off couldn't run (for example the Mailjet settings
-- weren't on the agents service yet), the issue was saved but never reached
-- Mailjet. HQ's newsletter review now offers "Make Mailjet draft" for such an
-- issue: it writes mailjet_draft_requested_at, and the agents' newsletter
-- gate listener claims it and runs the same hand-off again. The hand-off
-- records why it failed in mailjet_handoff_error, and clears it once a draft
-- is made. Both columns nullable. Nothing here sends: the hand-off only ever
-- makes a draft.

ALTER TABLE newsletter_runs
  ADD COLUMN IF NOT EXISTS mailjet_draft_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mailjet_handoff_error TEXT;

COMMENT ON COLUMN newsletter_runs.mailjet_draft_requested_at IS
  'Set by HQ to ask the agents to make the Mailjet draft again; cleared when claimed.';
COMMENT ON COLUMN newsletter_runs.mailjet_handoff_error IS
  'Why the last Mailjet hand-off made no draft, in plain words. Null once a draft is made.';
