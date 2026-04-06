-- =============================================
-- GAMES CRICKET BALL-BY-BALL SUPPORT
-- =============================================

CREATE TABLE IF NOT EXISTS public.game_cricket_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  batting_team_id uuid REFERENCES public.game_teams(id) ON DELETE SET NULL,
  bowling_team_id uuid REFERENCES public.game_teams(id) ON DELETE SET NULL,
  striker_member_id uuid REFERENCES public.game_team_members(id) ON DELETE SET NULL,
  non_striker_member_id uuid REFERENCES public.game_team_members(id) ON DELETE SET NULL,
  bowler_member_id uuid REFERENCES public.game_team_members(id) ON DELETE SET NULL,
  current_over integer NOT NULL DEFAULT 0,
  current_ball_in_over integer NOT NULL DEFAULT 0,
  last_wicket_type text,
  last_out_member_id uuid REFERENCES public.game_team_members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT game_cricket_states_game_id_unique UNIQUE (game_id)
);

CREATE TABLE IF NOT EXISTS public.game_cricket_player_stats (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.game_team_members(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.game_teams(id) ON DELETE CASCADE,
  runs_scored integer NOT NULL DEFAULT 0,
  balls_faced integer NOT NULL DEFAULT 0,
  fours integer NOT NULL DEFAULT 0,
  sixes integer NOT NULL DEFAULT 0,
  is_out boolean NOT NULL DEFAULT false,
  wicket_type text,
  dismissed_by_member_id uuid REFERENCES public.game_team_members(id) ON DELETE SET NULL,
  overs_bowled_balls integer NOT NULL DEFAULT 0,
  maidens integer NOT NULL DEFAULT 0,
  runs_conceded integer NOT NULL DEFAULT 0,
  wickets_taken integer NOT NULL DEFAULT 0,
  wides integer NOT NULL DEFAULT 0,
  no_balls integer NOT NULL DEFAULT 0,
  run_outs_involved integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT game_cricket_player_stats_game_member_unique UNIQUE (game_id, member_id)
);

ALTER TABLE public.game_cricket_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_cricket_player_stats ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_cricket_states TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_cricket_player_stats TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_game_cricket_states_updated_at') THEN
    CREATE TRIGGER update_game_cricket_states_updated_at
      BEFORE UPDATE ON public.game_cricket_states
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_game_cricket_player_stats_updated_at') THEN
    CREATE TRIGGER update_game_cricket_player_stats_updated_at
      BEFORE UPDATE ON public.game_cricket_player_stats
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

DROP POLICY IF EXISTS "Authenticated users can view cricket states" ON public.game_cricket_states;
DROP POLICY IF EXISTS "Admins and scorekeepers can manage cricket states" ON public.game_cricket_states;
DROP POLICY IF EXISTS "Authenticated users can view cricket player stats" ON public.game_cricket_player_stats;
DROP POLICY IF EXISTS "Admins and scorekeepers can manage cricket player stats" ON public.game_cricket_player_stats;

CREATE POLICY "Authenticated users can view cricket states"
  ON public.game_cricket_states
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins and scorekeepers can manage cricket states"
  ON public.game_cricket_states
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_cricket_states.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_update_scores = true)
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_cricket_states.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_update_scores = true)
    )
  );

CREATE POLICY "Authenticated users can view cricket player stats"
  ON public.game_cricket_player_stats
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins and scorekeepers can manage cricket player stats"
  ON public.game_cricket_player_stats
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_cricket_player_stats.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_update_scores = true)
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_cricket_player_stats.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_update_scores = true)
    )
  );

CREATE INDEX IF NOT EXISTS game_cricket_states_game_id_idx
  ON public.game_cricket_states (game_id);

CREATE INDEX IF NOT EXISTS game_cricket_player_stats_game_id_idx
  ON public.game_cricket_player_stats (game_id);

CREATE INDEX IF NOT EXISTS game_cricket_player_stats_team_id_idx
  ON public.game_cricket_player_stats (team_id);

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_cricket_states;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_cricket_player_stats;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;
END $$;
