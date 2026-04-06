-- =============================================
-- FIX GAME TEAMS TABLE NAME COLLISION
-- =============================================

CREATE TABLE IF NOT EXISTS public.game_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  captain_name text,
  color_tag text,
  score_adjustment integer NOT NULL DEFAULT 0,
  wickets integer NOT NULL DEFAULT 0,
  overs numeric(6,1) NOT NULL DEFAULT 0,
  current_batting boolean NOT NULL DEFAULT false,
  current_bowling boolean NOT NULL DEFAULT false,
  is_winner boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.game_teams ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_game_teams_updated_at') THEN
    CREATE TRIGGER update_game_teams_updated_at
      BEFORE UPDATE ON public.game_teams
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_teams TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view game teams" ON public.game_teams;
DROP POLICY IF EXISTS "Admins can manage game teams" ON public.game_teams;
DROP POLICY IF EXISTS "Admins and team managers can manage game teams" ON public.game_teams;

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

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT tc.constraint_name
    INTO constraint_name
  FROM information_schema.table_constraints tc
  JOIN information_schema.key_column_usage kcu
    ON tc.constraint_name = kcu.constraint_name
   AND tc.table_schema = kcu.table_schema
  WHERE tc.table_schema = 'public'
    AND tc.table_name = 'scores'
    AND tc.constraint_type = 'FOREIGN KEY'
    AND kcu.column_name = 'team_id'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.scores DROP CONSTRAINT %I', constraint_name);
  END IF;

  BEGIN
    ALTER TABLE public.scores
      ADD CONSTRAINT scores_team_id_fkey
      FOREIGN KEY (team_id) REFERENCES public.game_teams(id) ON DELETE CASCADE;
  EXCEPTION
    WHEN duplicate_object THEN NULL;
  END;
END $$;

DO $$
DECLARE
  constraint_name text;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'game_participants'
      AND column_name = 'team_id'
  ) THEN
    SELECT tc.constraint_name
      INTO constraint_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'game_participants'
      AND tc.constraint_type = 'FOREIGN KEY'
      AND kcu.column_name = 'team_id'
    LIMIT 1;

    IF constraint_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.game_participants DROP CONSTRAINT %I', constraint_name);
    END IF;

    BEGIN
      ALTER TABLE public.game_participants
        ADD CONSTRAINT game_participants_team_id_fkey
        FOREIGN KEY (team_id) REFERENCES public.game_teams(id) ON DELETE SET NULL;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

DO $$
DECLARE
  constraint_name text;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'game_team_members'
      AND column_name = 'team_id'
  ) THEN
    SELECT tc.constraint_name
      INTO constraint_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'game_team_members'
      AND tc.constraint_type = 'FOREIGN KEY'
      AND kcu.column_name = 'team_id'
    LIMIT 1;

    IF constraint_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.game_team_members DROP CONSTRAINT %I', constraint_name);
    END IF;

    BEGIN
      ALTER TABLE public.game_team_members
        ADD CONSTRAINT game_team_members_team_id_fkey
        FOREIGN KEY (team_id) REFERENCES public.game_teams(id) ON DELETE CASCADE;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;

DO $$
DECLARE
  constraint_name text;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'game_commentary'
      AND column_name = 'team_id'
  ) THEN
    SELECT tc.constraint_name
      INTO constraint_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'game_commentary'
      AND tc.constraint_type = 'FOREIGN KEY'
      AND kcu.column_name = 'team_id'
    LIMIT 1;

    IF constraint_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.game_commentary DROP CONSTRAINT %I', constraint_name);
    END IF;

    BEGIN
      ALTER TABLE public.game_commentary
        ADD CONSTRAINT game_commentary_team_id_fkey
        FOREIGN KEY (team_id) REFERENCES public.game_teams(id) ON DELETE SET NULL;
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END IF;
END $$;
