-- Team group chat messages.
CREATE TABLE IF NOT EXISTS public.team_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  content text NOT NULL CHECK (length(trim(content)) > 0 AND length(content) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS team_messages_team_id_created_at_idx
  ON public.team_messages (team_id, created_at);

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

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.team_messages;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
  END;
END $$;
