GRANT SELECT, INSERT, UPDATE, DELETE ON public.village_status_views TO authenticated;

DROP POLICY IF EXISTS "Users can update own status view" ON public.village_status_views;
CREATE POLICY "Users can update own status view"
  ON public.village_status_views
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
