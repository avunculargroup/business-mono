-- ============================================================
-- Report covers: page one of a PDF report, as a small image
-- ============================================================
-- Minute draws a cover from the title and publisher for every report. For a
-- PDF report, report watch now renders page one of BTS's stored copy to a
-- WebP and keeps it in its own bucket, so the original never leaves the
-- private `reports` bucket and only the picture of its first page is shown.
--
--   cover_path        the object's name in `report-covers`, or NULL
--   cover_checked_at  when the cover step last ran on this row, found or not,
--                     so a PDF that will not render is not retried every run
--
-- The bucket is private. Minute mints short-lived signed URLs server-side with
-- the subscriber's own session, and a subscriber may read a cover only while
-- its report is published.
-- ============================================================

ALTER TABLE client_reports
  ADD COLUMN IF NOT EXISTS cover_path TEXT,
  ADD COLUMN IF NOT EXISTS cover_checked_at TIMESTAMPTZ;

ALTER TABLE client_reports
  DROP CONSTRAINT IF EXISTS client_reports_cover_path_check;
ALTER TABLE client_reports
  ADD CONSTRAINT client_reports_cover_path_check
  CHECK (cover_path IS NULL OR cover_path ~ '^[0-9a-f-]{36}\.webp$');

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('report-covers', 'report-covers', false, 1048576, ARRAY['image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "report_covers_objects_team" ON storage.objects;
CREATE POLICY "report_covers_objects_team" ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'report-covers' AND public.is_team_member())
  WITH CHECK (bucket_id = 'report-covers' AND public.is_team_member());

-- A subscriber reads a cover only through a published report. The subquery
-- runs under client_reports' own RLS, which already limits a subscriber to
-- published rows.
DROP POLICY IF EXISTS "report_covers_objects_client_read" ON storage.objects;
CREATE POLICY "report_covers_objects_client_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'report-covers'
    AND public.current_client_account_id() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.client_reports cr
      WHERE cr.cover_path = storage.objects.name
        AND cr.status = 'published'
    )
  );
