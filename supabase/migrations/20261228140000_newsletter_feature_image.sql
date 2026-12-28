-- ============================================================
-- NEWSLETTER FEATURE IMAGE
-- Migration: 20261228140000_newsletter_feature_image
-- ============================================================
-- An issue of The Treasury Block can open with a feature image, which
-- the director picks in HQ from the pictures of the news stories that
-- went into it.
--
-- feature_image_options: the pictures to pick from, set by the agents
--   when the issue reaches review (the news items behind the approved
--   stories that have an image). Null on issues made before this, which
--   HQ then reads from the issue's own links.
-- feature_image: the one picked, or null for none. HQ copies the picture
--   into the newsletter-images bucket, so the email doesn't depend on
--   the publisher's server, and keeps where it came from for the credit.
-- ============================================================

ALTER TABLE newsletter_runs
  ADD COLUMN IF NOT EXISTS feature_image_options JSONB,
  ADD COLUMN IF NOT EXISTS feature_image JSONB;

COMMENT ON COLUMN newsletter_runs.feature_image_options IS
  'Pictures the director can pick the feature image from: [{image_url, story_id, story_title, source_title, source_url, source_name}]. Set by the agents at review.';
COMMENT ON COLUMN newsletter_runs.feature_image IS
  'The picked feature image: {url (our copy), original_url, credit, credit_url, story_title}, or null for none. Set by HQ.';

-- Public, because mail apps load the picture with no sign-in. Only the
-- team writes to it, and only pictures mail apps show.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'newsletter-images', 'newsletter-images', true, 5242880,
  ARRAY['image/jpeg', 'image/png', 'image/gif']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "newsletter_images_objects_insert" ON storage.objects;
CREATE POLICY "newsletter_images_objects_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'newsletter-images' AND public.is_team_member());

DROP POLICY IF EXISTS "newsletter_images_objects_select" ON storage.objects;
CREATE POLICY "newsletter_images_objects_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'newsletter-images' AND public.is_team_member());

DROP POLICY IF EXISTS "newsletter_images_objects_update" ON storage.objects;
CREATE POLICY "newsletter_images_objects_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'newsletter-images' AND public.is_team_member())
  WITH CHECK (bucket_id = 'newsletter-images' AND public.is_team_member());
