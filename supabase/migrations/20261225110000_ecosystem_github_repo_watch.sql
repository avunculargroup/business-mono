-- A watch on a GitHub repository itself, beside its releases: whether it has
-- been archived, the licence GitHub detects, and whether a new version has
-- appeared within the expected gap. Emits discontinuity, policy_change and
-- staleness changes, which the change_type CHECK already admits.

ALTER TABLE ecosystem_watches DROP CONSTRAINT IF EXISTS ecosystem_watches_watch_type_check;
ALTER TABLE ecosystem_watches ADD CONSTRAINT ecosystem_watches_watch_type_check
  CHECK (watch_type IN (
    'regulatory_register', 'github_release', 'github_advisory', 'github_repo',
    'rss', 'newsletter', 'status_page', 'attestation', 'policy_diff'
  ));
