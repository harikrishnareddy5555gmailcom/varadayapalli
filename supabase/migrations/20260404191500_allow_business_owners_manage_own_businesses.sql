DROP POLICY IF EXISTS "Admins can manage businesses" ON public.businesses;
DROP POLICY IF EXISTS "Business owners can update their own businesses" ON public.businesses;
DROP POLICY IF EXISTS "Business owners can delete their own businesses" ON public.businesses;

CREATE POLICY "Admins can manage businesses"
  ON public.businesses
  FOR ALL
  USING (
    has_role(auth.uid(), 'super_admin'::app_role)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'moderator'::app_role)
  );

CREATE POLICY "Business owners can update their own businesses"
  ON public.businesses
  FOR UPDATE
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Business owners can delete their own businesses"
  ON public.businesses
  FOR DELETE
  USING (auth.uid() = owner_id);
