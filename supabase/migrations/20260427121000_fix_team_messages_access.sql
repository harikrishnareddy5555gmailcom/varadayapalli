-- Fix existing deployments where team_messages was created without REST grants.
GRANT SELECT, INSERT, DELETE ON public.team_messages TO authenticated;

ALTER TABLE public.team_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view team messages" ON public.team_messages;
CREATE POLICY "Authenticated users can view team messages"
  ON public.team_messages
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authenticated users can send team messages" ON public.team_messages;
CREATE POLICY "Authenticated users can send team messages"
  ON public.team_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authors and admins can delete team messages" ON public.team_messages;
CREATE POLICY "Authors and admins can delete team messages"
  ON public.team_messages
  FOR DELETE
  TO authenticated
  USING (
    auth.uid() = user_id OR
    has_role(auth.uid(), 'super_admin') OR
    has_role(auth.uid(), 'admin') OR
    has_role(auth.uid(), 'moderator')
  );
