DROP POLICY IF EXISTS "Village members can view active statuses" ON public.village_statuses;

CREATE POLICY "Village members can view active statuses"
  ON public.village_statuses
  FOR SELECT
  TO authenticated
  USING (
    author_id = auth.uid()
    OR public.can_user_view_status(id, auth.uid())
  );
