-- =============================================
-- EXPAND GAMES FOR LIVE FESTIVAL MANAGEMENT
-- =============================================

ALTER TABLE public.games
  ADD COLUMN IF NOT EXISTS game_type text NOT NULL DEFAULT 'custom',
  ADD COLUMN IF NOT EXISTS rules_summary text,
  ADD COLUMN IF NOT EXISTS scoring_mode text NOT NULL DEFAULT 'points',
  ADD COLUMN IF NOT EXISTS target_score integer,
  ADD COLUMN IF NOT EXISTS match_duration_minutes integer,
  ADD COLUMN IF NOT EXISTS overs_limit integer,
  ADD COLUMN IF NOT EXISTS venue text,
  ADD COLUMN IF NOT EXISTS winner_team_id uuid;

ALTER TABLE public.games
  DROP CONSTRAINT IF EXISTS games_game_type_check;

ALTER TABLE public.games
  ADD CONSTRAINT games_game_type_check
  CHECK (game_type IN ('kabaddi', 'cricket', 'volleyball', 'tug_of_war', 'running', 'custom'));

ALTER TABLE public.games
  DROP CONSTRAINT IF EXISTS games_scoring_mode_check;

ALTER TABLE public.games
  ADD CONSTRAINT games_scoring_mode_check
  CHECK (scoring_mode IN ('points', 'time', 'overs'));

CREATE TABLE IF NOT EXISTS public.game_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.game_teams ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.game_teams
  ADD COLUMN IF NOT EXISTS captain_name text,
  ADD COLUMN IF NOT EXISTS color_tag text,
  ADD COLUMN IF NOT EXISTS score_adjustment integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS wickets integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS overs numeric(6,1) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS current_batting boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS current_bowling boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_winner boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_teams_updated_at') THEN
    CREATE TRIGGER update_teams_updated_at
      BEFORE UPDATE ON public.game_teams
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

ALTER TABLE public.scores
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS score_type text NOT NULL DEFAULT 'points',
  ADD COLUMN IF NOT EXISTS over_marker text,
  ADD COLUMN IF NOT EXISTS batter_name text,
  ADD COLUMN IF NOT EXISTS bowler_name text;

ALTER TABLE public.scores
  DROP CONSTRAINT IF EXISTS scores_score_type_check;

ALTER TABLE public.scores
  ADD CONSTRAINT scores_score_type_check
  CHECK (score_type IN ('points', 'bonus', 'wicket', 'over', 'note'));

CREATE TABLE IF NOT EXISTS public.game_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  team_id uuid NOT NULL REFERENCES public.game_teams(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  member_name text NOT NULL,
  role text NOT NULL DEFAULT 'player',
  jersey_number text,
  is_playing boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.game_team_members ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.game_commentary (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.game_teams(id) ON DELETE SET NULL,
  commentary text NOT NULL,
  over_marker text,
  created_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.game_commentary ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.game_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  granted_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  can_manage_game boolean NOT NULL DEFAULT false,
  can_manage_teams boolean NOT NULL DEFAULT false,
  can_update_scores boolean NOT NULL DEFAULT false,
  can_add_commentary boolean NOT NULL DEFAULT false,
  can_upload_memories boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT game_permissions_game_user_unique UNIQUE (game_id, user_id)
);

ALTER TABLE public.game_permissions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_game_permissions_updated_at') THEN
    CREATE TRIGGER update_game_permissions_updated_at
      BEFORE UPDATE ON public.game_permissions
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_team_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_commentary TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_teams TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view games" ON public.games;
DROP POLICY IF EXISTS "Admins can manage games" ON public.games;
DROP POLICY IF EXISTS "Admins and game managers can manage games" ON public.games;
DROP POLICY IF EXISTS "Authenticated users can view game teams" ON public.game_teams;
DROP POLICY IF EXISTS "Admins can manage game teams" ON public.game_teams;
DROP POLICY IF EXISTS "Admins and team managers can manage game teams" ON public.game_teams;
DROP POLICY IF EXISTS "Authenticated users can view scores" ON public.scores;
DROP POLICY IF EXISTS "Admins can manage scores" ON public.scores;
DROP POLICY IF EXISTS "Admins and scorekeepers can manage scores" ON public.scores;
DROP POLICY IF EXISTS "Authenticated users can view timers" ON public.game_timers;
DROP POLICY IF EXISTS "Admins can manage timers" ON public.game_timers;
DROP POLICY IF EXISTS "Admins and game managers can manage timers" ON public.game_timers;
DROP POLICY IF EXISTS "Users can add memories" ON public.game_memories;
DROP POLICY IF EXISTS "Authors and admins can manage memories" ON public.game_memories;
DROP POLICY IF EXISTS "Authenticated users can view game team members" ON public.game_team_members;
DROP POLICY IF EXISTS "Admins can manage game team members" ON public.game_team_members;
DROP POLICY IF EXISTS "Admins and team managers can manage game team members" ON public.game_team_members;
DROP POLICY IF EXISTS "Authenticated users can view game commentary" ON public.game_commentary;
DROP POLICY IF EXISTS "Authorized users can add commentary" ON public.game_commentary;
DROP POLICY IF EXISTS "Authenticated users can view game permissions" ON public.game_permissions;
DROP POLICY IF EXISTS "Admins can manage game permissions" ON public.game_permissions;

CREATE POLICY "Authenticated users can view games"
  ON public.games
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins and game managers can manage games"
  ON public.games
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = games.id
        AND gp.user_id = auth.uid()
        AND gp.can_manage_game = true
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = games.id
        AND gp.user_id = auth.uid()
        AND gp.can_manage_game = true
    )
  );

CREATE POLICY "Authenticated users can view game teams"
  ON public.game_teams
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins and team managers can manage game teams"
  ON public.game_teams
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_teams.game_id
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
      WHERE gp.game_id = game_teams.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_manage_teams = true)
    )
  );

CREATE POLICY "Authenticated users can view scores"
  ON public.scores
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins and scorekeepers can manage scores"
  ON public.scores
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = scores.game_id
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
      WHERE gp.game_id = scores.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_update_scores = true)
    )
  );

CREATE POLICY "Authenticated users can view timers"
  ON public.game_timers
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins and game managers can manage timers"
  ON public.game_timers
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_timers.game_id
        AND gp.user_id = auth.uid()
        AND gp.can_manage_game = true
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_timers.game_id
        AND gp.user_id = auth.uid()
        AND gp.can_manage_game = true
    )
  );

CREATE POLICY "Users can add memories"
  ON public.game_memories
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_memories.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_upload_memories = true)
    ) OR
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role)
  );

CREATE POLICY "Authors and admins can manage memories"
  ON public.game_memories
  FOR ALL
  TO authenticated
  USING (
    auth.uid() = user_id OR
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_memories.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_upload_memories = true)
    )
  )
  WITH CHECK (
    auth.uid() = user_id OR
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_memories.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_upload_memories = true)
    )
  );

CREATE POLICY "Authenticated users can view game team members"
  ON public.game_team_members
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins and team managers can manage game team members"
  ON public.game_team_members
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_team_members.game_id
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
      WHERE gp.game_id = game_team_members.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_manage_teams = true)
    )
  );

CREATE POLICY "Authenticated users can view game commentary"
  ON public.game_commentary
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authorized users can add commentary"
  ON public.game_commentary
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_commentary.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_add_commentary = true)
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1
      FROM public.game_permissions gp
      WHERE gp.game_id = game_commentary.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_add_commentary = true)
    )
  );

CREATE POLICY "Authenticated users can view game permissions"
  ON public.game_permissions
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Admins can manage game permissions"
  ON public.game_permissions
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role)
  );
