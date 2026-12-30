-- ============================================================
-- reports storage: team members only
-- ============================================================
-- The bucket's four policies (20260803000000_add_report_watch) admitted any
-- `authenticated` session. Minute subscribers are `authenticated` too, so one
-- could list, read, overwrite and delete every stored report, the
-- internal-only ones included. This brings the bucket in line with
-- platform-files (20261108000004) and the papers bucket.
--
-- Unaffected, by design:
--   * report watch writes and reads with the service-role key, which bypasses
--     RLS, so `service_role` needs no policy;
--   * no app reads this bucket with a user session today: HQ links to the
--     publisher, and Minute never serves the stored copy.
-- ============================================================

DROP POLICY IF EXISTS "reports_objects_insert" ON storage.objects;
CREATE POLICY "reports_objects_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'reports' AND public.is_team_member());

DROP POLICY IF EXISTS "reports_objects_select" ON storage.objects;
CREATE POLICY "reports_objects_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'reports' AND public.is_team_member());

DROP POLICY IF EXISTS "reports_objects_update" ON storage.objects;
CREATE POLICY "reports_objects_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'reports' AND public.is_team_member())
  WITH CHECK (bucket_id = 'reports' AND public.is_team_member());

DROP POLICY IF EXISTS "reports_objects_delete" ON storage.objects;
CREATE POLICY "reports_objects_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'reports' AND public.is_team_member());
