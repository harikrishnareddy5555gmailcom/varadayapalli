-- =============================================
-- GAMES PLAYER LIMITS + SUBSTITUTIONS
-- =============================================

ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS max_players_per_team integer;

ALTER TABLE public.game_team_members
  ADD COLUMN IF NOT EXISTS is_playing boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.game_substitutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.game_teams(id) ON DELETE CASCADE,
  player_out_name text NOT NULL,
  player_in_name text NOT NULL,
  note text,
  created_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.game_substitutions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_substitutions TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view game substitutions" ON public.game_substitutions;
DROP POLICY IF EXISTS "Admins and team managers can manage game substitutions" ON public.game_substitutions;

CREATE POLICY "Authenticated users can view game substitutions"
  ON public.game_substitutions
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins and team managers can manage game substitutions"
  ON public.game_substitutions
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_substitutions.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_manage_teams = true)
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_substitutions.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_manage_teams = true)
    )
  );

CREATE INDEX IF NOT EXISTS games_max_players_idx
  ON public.games (max_players_per_team);

CREATE INDEX IF NOT EXISTS game_substitutions_game_id_created_at_idx
  ON public.game_substitutions (game_id, created_at DESC);

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_substitutions;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;
END $$;
