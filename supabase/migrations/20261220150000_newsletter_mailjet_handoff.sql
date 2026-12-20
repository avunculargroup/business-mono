-- The Treasury Note hands each saved issue to Mailjet as a draft campaign.
--
-- newsletter_runs keeps the run's publication settings and whether it hands
-- off, because a run that resumes from a gate days later no longer has its
-- launch input; and the Mailjet draft's id, so the hand-off happens once per
-- run. All nullable/defaulted, so runs without a hand-off are unaffected.

ALTER TABLE newsletter_runs
  ADD COLUMN IF NOT EXISTS mailjet_handoff       BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS publication_name      TEXT,
  ADD COLUMN IF NOT EXISTS tagline               TEXT,
  ADD COLUMN IF NOT EXISTS from_bts              JSONB,
  ADD COLUMN IF NOT EXISTS mailjet_draft_id      TEXT,
  ADD COLUMN IF NOT EXISTS mailjet_handed_off_at TIMESTAMPTZ;

COMMENT ON COLUMN newsletter_runs.mailjet_draft_id IS
  'Mailjet campaign draft id once the saved issue was handed off. A draft only: sending is done by a person in Mailjet.';

-- Turn the hand-off on for The Treasury Note's routine (still inactive). Until
-- the Mailjet keys are set, a saved issue gets a "Mailjet isn''t set up yet"
-- email instead of a draft.
UPDATE routines
SET action_config = action_config || jsonb_build_object('mailjet_handoff', true)
WHERE name = 'The Treasury Note'
  AND action_type = 'newsletter'
  AND NOT (action_config ? 'mailjet_handoff');
