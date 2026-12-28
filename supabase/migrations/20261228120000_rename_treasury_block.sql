-- The Treasury Note is now The Treasury Block (Chris, 28 Dec 2026). Data only.
--
-- The routine's own name and the publication name its runs carry change, so
-- the next issue is titled The Treasury Block. Every run of the publication
-- takes the new name, so a new issue still finds the earlier ones when it
-- checks them for repeats. An issue not yet sent or scheduled is retitled too,
-- in HQ and, once the director presses "Update with the latest design", in its
-- Mailjet draft. One already sent keeps the name it went out under.

UPDATE routines
SET name = 'The Treasury Block',
    dashboard_title = 'The Treasury Block',
    description = replace(description, 'The Treasury Note', 'The Treasury Block'),
    action_config = jsonb_set(action_config, '{publication_name}', to_jsonb('The Treasury Block'::text))
WHERE action_type = 'newsletter'
  AND action_config ->> 'publication_name' = 'The Treasury Note';

UPDATE content_items c
SET title = replace(c.title, 'The Treasury Note', 'The Treasury Block'),
    body = replace(c.body, 'The Treasury Note', 'The Treasury Block')
FROM newsletter_runs r
WHERE r.content_item_id = c.id
  AND r.publication_name = 'The Treasury Note'
  AND r.mailjet_sent_at IS NULL
  AND r.mailjet_scheduled_for IS NULL;

UPDATE newsletter_runs
SET gate_draft_markdown = replace(gate_draft_markdown, 'The Treasury Note', 'The Treasury Block'),
    gate_message = replace(gate_message, 'The Treasury Note', 'The Treasury Block')
WHERE publication_name = 'The Treasury Note'
  AND mailjet_sent_at IS NULL
  AND mailjet_scheduled_for IS NULL;

UPDATE newsletter_runs
SET publication_name = 'The Treasury Block'
WHERE publication_name = 'The Treasury Note';
