-- Seed a dormant weekly routine for The Treasury Note, BTS's free weekly
-- bitcoin newsletter (formerly the Weekly Bitcoin Brief). It runs the existing
-- newsletter workflow with the publication's own name, tagline, audience and
-- voice. Left inactive (is_active = FALSE) so it never fires until the team
-- switches it on from /routines; "Run now" still runs it once for a test.
--
-- Monday 06:30 Melbourne: the run gathers the past week, Rex picks the stories
-- and the run pauses at gate 1, which is when the director gets the "pick this
-- week's stories" email and Signal message.

INSERT INTO routines (
  name, description, agent_name, action_type, action_config,
  frequency, time_of_day, timezone, next_run_at,
  show_on_dashboard, dashboard_title, is_active
)
SELECT
  'The Treasury Note',
  'Drafts The Treasury Note, the free weekly newsletter, from the past week''s news. Suspends for approval of the stories, then of the draft.',
  'charlie', 'newsletter',
  jsonb_build_object(
    'time_range', 'week',
    'story_count', 5,
    'target_word_count', 150,
    'publication_name', 'The Treasury Note',
    'tagline', 'Bitcoin for Australian balance sheets',
    'audience_context', 'Australians following bitcoin, from curious newcomers to SMSF trustees and business owners who hold it. Busy, sceptical of hype, and keen to know what the week''s news means for them.',
    'voice', 'Friendly, plain Australian English, like a well-informed colleague over a cuppa. Short sentences. Explain any term a newcomer would not know in a few words. A light touch of humour where it fits. Facts first, then what they mean; never tell readers what to buy or sell.'
  ),
  'weekly', '06:30', 'Australia/Melbourne',
  '2027-01-04 06:30:00+11',
  FALSE, 'The Treasury Note', FALSE
WHERE NOT EXISTS (
  SELECT 1 FROM routines r
  WHERE r.name = 'The Treasury Note' AND r.action_type = 'newsletter'
);
