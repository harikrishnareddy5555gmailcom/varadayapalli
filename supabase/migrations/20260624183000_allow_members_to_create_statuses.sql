DROP POLICY IF EXISTS "Village members can create statuses" ON public.village_statuses;

CREATE POLICY "Village members can create statuses"
  ON public.village_statuses
  FOR INSERT
  TO authenticated
  WITH CHECK (true);
