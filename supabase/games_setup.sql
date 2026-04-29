-- =====================
-- 20260405111715_add_games_tables.sql
-- =====================

-- =============================================
-- GAMES TABLES
-- =============================================

-- GAMES TABLE
CREATE TABLE IF NOT EXISTS public.games (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  village_id UUID NOT NULL REFERENCES public.villages(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  festival_date TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'ongoing', 'completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'games' AND policyname = 'Authenticated users can view games') THEN
        DROP POLICY "Authenticated users can view games" ON public.games;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Authenticated users can view games" ON public.games;
CREATE POLICY "Authenticated users can view games" ON public.games
      FOR SELECT USING (true);
END $$;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'games' AND policyname = 'Admins can manage games') THEN
        DROP POLICY "Admins can manage games" ON public.games;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Admins can manage games" ON public.games;
CREATE POLICY "Admins can manage games" ON public.games
      FOR ALL USING (true);
END $$;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_games_updated_at') THEN
        CREATE TRIGGER update_games_updated_at
          BEFORE UPDATE ON public.games
          FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
    END IF;
END $$;

-- GAME TEAMS TABLE
CREATE TABLE IF NOT EXISTS public.game_teams (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.game_teams ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_teams' AND policyname = 'Authenticated users can view game teams') THEN
        DROP POLICY "Authenticated users can view game teams" ON public.game_teams;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Authenticated users can view game teams" ON public.game_teams;
CREATE POLICY "Authenticated users can view game teams" ON public.game_teams
      FOR SELECT USING (true);
END $$;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_teams' AND policyname = 'Admins can manage game teams') THEN
        DROP POLICY "Admins can manage game teams" ON public.game_teams;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Admins can manage game teams" ON public.game_teams;
CREATE POLICY "Admins can manage game teams" ON public.game_teams
      FOR ALL USING (true);
END $$;

-- GAME_PARTICIPANTS TABLE
CREATE TABLE IF NOT EXISTS public.game_participants (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.game_teams(id) ON DELETE SET NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'spectator')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.game_participants ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_participants' AND policyname = 'Authenticated users can view participants') THEN
        DROP POLICY "Authenticated users can view participants" ON public.game_participants;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Authenticated users can view participants" ON public.game_participants;
CREATE POLICY "Authenticated users can view participants" ON public.game_participants
      FOR SELECT USING (true);
END $$;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_participants' AND policyname = 'Users can join games') THEN
        DROP POLICY "Users can join games" ON public.game_participants;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Users can join games" ON public.game_participants;
CREATE POLICY "Users can join games" ON public.game_participants
      FOR INSERT WITH CHECK (true);
END $$;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_participants' AND policyname = 'Admins can manage participants') THEN
        DROP POLICY "Admins can manage participants" ON public.game_participants;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Admins can manage participants" ON public.game_participants;
CREATE POLICY "Admins can manage participants" ON public.game_participants
      FOR ALL USING (true);
END $$;

-- SCORES TABLE
CREATE TABLE IF NOT EXISTS public.scores (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.game_teams(id) ON DELETE CASCADE,
  points INTEGER NOT NULL DEFAULT 0,
  description TEXT,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.scores ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'scores' AND policyname = 'Authenticated users can view scores') THEN
        DROP POLICY "Authenticated users can view scores" ON public.scores;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Authenticated users can view scores" ON public.scores;
CREATE POLICY "Authenticated users can view scores" ON public.scores
      FOR SELECT USING (true);
END $$;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'scores' AND policyname = 'Admins can manage scores') THEN
        DROP POLICY "Admins can manage scores" ON public.scores;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Admins can manage scores" ON public.scores;
CREATE POLICY "Admins can manage scores" ON public.scores
      FOR ALL USING (true);
END $$;

-- GAME_MEMORIES TABLE
CREATE TABLE IF NOT EXISTS public.game_memories (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  image_url TEXT,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.game_memories ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_memories' AND policyname = 'Authenticated users can view memories') THEN
        DROP POLICY "Authenticated users can view memories" ON public.game_memories;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Authenticated users can view memories" ON public.game_memories;
CREATE POLICY "Authenticated users can view memories" ON public.game_memories
      FOR SELECT USING (true);
END $$;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_memories' AND policyname = 'Users can add memories') THEN
        DROP POLICY "Users can add memories" ON public.game_memories;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Users can add memories" ON public.game_memories;
CREATE POLICY "Users can add memories" ON public.game_memories
      FOR INSERT WITH CHECK (true);
END $$;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_memories' AND policyname = 'Admins can manage memories') THEN
        DROP POLICY "Admins can manage memories" ON public.game_memories;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Admins can manage memories" ON public.game_memories;
CREATE POLICY "Admins can manage memories" ON public.game_memories
      FOR ALL USING (true);
END $$;

-- GAME_TIMERS TABLE
CREATE TABLE IF NOT EXISTS public.game_timers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  game_id UUID NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  start_time TIMESTAMPTZ,
  end_time TIMESTAMPTZ,
  duration INTERVAL,
  is_active BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.game_timers ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_timers' AND policyname = 'Authenticated users can view timers') THEN
        DROP POLICY "Authenticated users can view timers" ON public.game_timers;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Authenticated users can view timers" ON public.game_timers;
CREATE POLICY "Authenticated users can view timers" ON public.game_timers
      FOR SELECT USING (true);
END $$;

DO $$
BEGIN
    -- Drop existing policy if it exists
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'game_timers' AND policyname = 'Admins can manage timers') THEN
        DROP POLICY "Admins can manage timers" ON public.game_timers;
    END IF;
    
    -- Create new policy
    DROP POLICY IF EXISTS "Admins can manage timers" ON public.game_timers;
CREATE POLICY "Admins can manage timers" ON public.game_timers
      FOR ALL USING (true);
END $$;


-- =====================
-- 20260405124500_fix_games_rls_and_grants.sql
-- =====================

-- =============================================
-- FIX GAMES TABLE GRANTS + RLS
-- =============================================

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.games TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_teams TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_participants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.scores TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_memories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_timers TO authenticated;

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_timers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view games" ON public.games;
DROP POLICY IF EXISTS "Admins can manage games" ON public.games;
DROP POLICY IF EXISTS "Authenticated users can view game teams" ON public.game_teams;
DROP POLICY IF EXISTS "Admins can manage game teams" ON public.game_teams;
DROP POLICY IF EXISTS "Authenticated users can view participants" ON public.game_participants;
DROP POLICY IF EXISTS "Users can join games" ON public.game_participants;
DROP POLICY IF EXISTS "Admins can manage participants" ON public.game_participants;
DROP POLICY IF EXISTS "Authenticated users can view scores" ON public.scores;
DROP POLICY IF EXISTS "Admins can manage scores" ON public.scores;
DROP POLICY IF EXISTS "Authenticated users can view memories" ON public.game_memories;
DROP POLICY IF EXISTS "Users can add memories" ON public.game_memories;
DROP POLICY IF EXISTS "Admins can manage memories" ON public.game_memories;
DROP POLICY IF EXISTS "Authenticated users can view timers" ON public.game_timers;
DROP POLICY IF EXISTS "Admins can manage timers" ON public.game_timers;

DROP POLICY IF EXISTS "Authenticated users can view games" ON public.games;
CREATE POLICY "Authenticated users can view games"
  ON public.games
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins can manage games" ON public.games;
CREATE POLICY "Admins can manage games"
  ON public.games
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  );

DROP POLICY IF EXISTS "Authenticated users can view game teams" ON public.game_teams;
CREATE POLICY "Authenticated users can view game teams"
  ON public.game_teams
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins can manage game teams" ON public.game_teams;
CREATE POLICY "Admins can manage game teams"
  ON public.game_teams
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  );

DROP POLICY IF EXISTS "Authenticated users can view participants" ON public.game_participants;
CREATE POLICY "Authenticated users can view participants"
  ON public.game_participants
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Users can join games" ON public.game_participants;
CREATE POLICY "Users can join games"
  ON public.game_participants
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can leave their own participation" ON public.game_participants;
CREATE POLICY "Users can leave their own participation"
  ON public.game_participants
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can manage participants" ON public.game_participants;
CREATE POLICY "Admins can manage participants"
  ON public.game_participants
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  );

DROP POLICY IF EXISTS "Authenticated users can view scores" ON public.scores;
CREATE POLICY "Authenticated users can view scores"
  ON public.scores
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins can manage scores" ON public.scores;
CREATE POLICY "Admins can manage scores"
  ON public.scores
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  );

DROP POLICY IF EXISTS "Authenticated users can view memories" ON public.game_memories;
CREATE POLICY "Authenticated users can view memories"
  ON public.game_memories
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Users can add memories" ON public.game_memories;
CREATE POLICY "Users can add memories"
  ON public.game_memories
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authors and admins can manage memories" ON public.game_memories;
CREATE POLICY "Authors and admins can manage memories"
  ON public.game_memories
  FOR ALL
  TO authenticated
  USING (
    auth.uid() = user_id OR
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  )
  WITH CHECK (
    auth.uid() = user_id OR
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  );

DROP POLICY IF EXISTS "Authenticated users can view timers" ON public.game_timers;
CREATE POLICY "Authenticated users can view timers"
  ON public.game_timers
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins can manage timers" ON public.game_timers;
CREATE POLICY "Admins can manage timers"
  ON public.game_timers
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role)
  );


-- =====================
-- 20260405133000_expand_games_live_management.sql
-- =====================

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

DROP POLICY IF EXISTS "Authenticated users can view games" ON public.games;
CREATE POLICY "Authenticated users can view games"
  ON public.games
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and game managers can manage games" ON public.games;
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

DROP POLICY IF EXISTS "Authenticated users can view game teams" ON public.game_teams;
CREATE POLICY "Authenticated users can view game teams"
  ON public.game_teams
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and team managers can manage game teams" ON public.game_teams;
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

DROP POLICY IF EXISTS "Authenticated users can view scores" ON public.scores;
CREATE POLICY "Authenticated users can view scores"
  ON public.scores
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and scorekeepers can manage scores" ON public.scores;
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

DROP POLICY IF EXISTS "Authenticated users can view timers" ON public.game_timers;
CREATE POLICY "Authenticated users can view timers"
  ON public.game_timers
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and game managers can manage timers" ON public.game_timers;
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

DROP POLICY IF EXISTS "Users can add memories" ON public.game_memories;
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

DROP POLICY IF EXISTS "Authors and admins can manage memories" ON public.game_memories;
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

DROP POLICY IF EXISTS "Authenticated users can view game team members" ON public.game_team_members;
CREATE POLICY "Authenticated users can view game team members"
  ON public.game_team_members
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and team managers can manage game team members" ON public.game_team_members;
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

DROP POLICY IF EXISTS "Authenticated users can view game commentary" ON public.game_commentary;
CREATE POLICY "Authenticated users can view game commentary"
  ON public.game_commentary
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Authorized users can add commentary" ON public.game_commentary;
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

DROP POLICY IF EXISTS "Authenticated users can view game permissions" ON public.game_permissions;
CREATE POLICY "Authenticated users can view game permissions"
  ON public.game_permissions
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins can manage game permissions" ON public.game_permissions;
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


-- =====================
-- 20260405160000_games_timer_permissions_and_indexes.sql
-- =====================

-- =============================================
-- GAMES TIMER + PERMISSION SUPPORT
-- =============================================

ALTER TABLE public.game_permissions
  ADD COLUMN IF NOT EXISTS can_control_timer boolean NOT NULL DEFAULT false;

ALTER TABLE public.game_timers
  ADD COLUMN IF NOT EXISTS paused_elapsed_seconds integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS timer_mode text NOT NULL DEFAULT 'countdown';

ALTER TABLE public.game_timers
  DROP CONSTRAINT IF EXISTS game_timers_timer_mode_check;

ALTER TABLE public.game_timers
  ADD CONSTRAINT game_timers_timer_mode_check
  CHECK (timer_mode IN ('countdown', 'running'));

WITH ranked_timers AS (
  SELECT
    id,
    row_number() OVER (
      PARTITION BY game_id
      ORDER BY created_at DESC, id DESC
    ) AS row_num
  FROM public.game_timers
)
DELETE FROM public.game_timers gt
USING ranked_timers rt
WHERE gt.id = rt.id
  AND rt.row_num > 1;

CREATE UNIQUE INDEX IF NOT EXISTS game_timers_game_id_unique
  ON public.game_timers (game_id);

CREATE INDEX IF NOT EXISTS games_village_status_idx
  ON public.games (village_id, status, festival_date DESC);

CREATE INDEX IF NOT EXISTS game_teams_game_id_idx
  ON public.game_teams (game_id);

CREATE INDEX IF NOT EXISTS game_team_members_game_id_idx
  ON public.game_team_members (game_id);

CREATE INDEX IF NOT EXISTS game_team_members_team_id_idx
  ON public.game_team_members (team_id);

CREATE INDEX IF NOT EXISTS scores_game_id_timestamp_idx
  ON public.scores (game_id, timestamp DESC);

CREATE INDEX IF NOT EXISTS game_commentary_game_id_created_at_idx
  ON public.game_commentary (game_id, created_at DESC);

CREATE INDEX IF NOT EXISTS game_permissions_game_user_idx
  ON public.game_permissions (game_id, user_id);

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.games;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_teams;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_team_members;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.scores;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_commentary;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_permissions;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;

  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_timers;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;
END $$;


-- =====================
-- 20260405173000_games_player_limits_and_substitutions.sql
-- =====================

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

DROP POLICY IF EXISTS "Authenticated users can view game substitutions" ON public.game_substitutions;
CREATE POLICY "Authenticated users can view game substitutions"
  ON public.game_substitutions
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and team managers can manage game substitutions" ON public.game_substitutions;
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


-- =====================
-- 20260405190000_games_memories_realtime.sql
-- =====================

-- =============================================
-- GAMES MEMORIES REALTIME SUPPORT
-- =============================================

CREATE INDEX IF NOT EXISTS game_memories_game_id_created_at_idx
  ON public.game_memories (game_id, created_at DESC);

DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_memories;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;
END $$;


-- =====================
-- 20260406101500_games_cricket_ball_by_ball.sql
-- =====================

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

DROP POLICY IF EXISTS "Authenticated users can view cricket states" ON public.game_cricket_states;
CREATE POLICY "Authenticated users can view cricket states"
  ON public.game_cricket_states
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and scorekeepers can manage cricket states" ON public.game_cricket_states;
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

DROP POLICY IF EXISTS "Authenticated users can view cricket player stats" ON public.game_cricket_player_stats;
CREATE POLICY "Authenticated users can view cricket player stats"
  ON public.game_cricket_player_stats
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Admins and scorekeepers can manage cricket player stats" ON public.game_cricket_player_stats;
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


  