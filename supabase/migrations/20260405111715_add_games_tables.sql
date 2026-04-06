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
    CREATE POLICY "Admins can manage timers" ON public.game_timers
      FOR ALL USING (true);
END $$;
