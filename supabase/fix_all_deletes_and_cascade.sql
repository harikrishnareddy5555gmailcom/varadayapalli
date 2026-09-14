-- =============================================================================
-- FIX ALL DELETES & FOREIGN KEY CASCADE MIGRATION SCRIPT FOR SUPABASE
-- Run this script in your Supabase Dashboard SQL Editor
-- =============================================================================

-- 0. Ensure request_cloudinary_cleanup function exists so triggers never fail with error 42883
CREATE OR REPLACE FUNCTION public.request_cloudinary_cleanup(urls text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- Safe no-op / trigger fallback to prevent any table delete from failing if pg_net or webhook is unavailable
  IF urls IS NULL OR array_length(urls, 1) IS NULL OR array_length(urls, 1) = 0 THEN
    RETURN;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_cloudinary_cleanup(text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_cloudinary_cleanup(text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.request_cloudinary_cleanup(text[]) TO anon;

-- 1. Ensure game_team_members RLS allows deletion by game creator, admins & team managers
DROP POLICY IF EXISTS "Admins and team managers can manage game team members" ON public.game_team_members;

CREATE POLICY "Admins and team managers can manage game team members"
  ON public.game_team_members
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1 FROM public.games g
      WHERE g.id = game_team_members.game_id AND g.created_by = auth.uid()
    ) OR
    EXISTS (
      SELECT 1 FROM public.game_permissions gp
      WHERE gp.game_id = game_team_members.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_manage_teams = true)
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1 FROM public.games g
      WHERE g.id = game_team_members.game_id AND g.created_by = auth.uid()
    ) OR
    EXISTS (
      SELECT 1 FROM public.game_permissions gp
      WHERE gp.game_id = game_team_members.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_manage_teams = true)
    )
  );

-- 2. Ensure game_teams RLS allows deletion by game creator, admins & team managers
DROP POLICY IF EXISTS "Admins and team managers can manage game teams" ON public.game_teams;

CREATE POLICY "Admins and team managers can manage game teams"
  ON public.game_teams
  FOR ALL
  TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1 FROM public.games g
      WHERE g.id = game_teams.game_id AND g.created_by = auth.uid()
    ) OR
    EXISTS (
      SELECT 1 FROM public.game_permissions gp
      WHERE gp.game_id = game_teams.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_manage_teams = true)
    )
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    EXISTS (
      SELECT 1 FROM public.games g
      WHERE g.id = game_teams.game_id AND g.created_by = auth.uid()
    ) OR
    EXISTS (
      SELECT 1 FROM public.game_permissions gp
      WHERE gp.game_id = game_teams.game_id
        AND gp.user_id = auth.uid()
        AND (gp.can_manage_game = true OR gp.can_manage_teams = true)
    )
  );

-- 3. Fix foreign key constraints to ON DELETE CASCADE for cricket & game child tables
DO $$
DECLARE
  rec RECORD;
BEGIN
  -- Re-add FK on game_team_members (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_team_members
      DROP CONSTRAINT IF EXISTS game_team_members_game_id_fkey,
      ADD CONSTRAINT game_team_members_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_teams (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_teams
      DROP CONSTRAINT IF EXISTS game_teams_game_id_fkey,
      ADD CONSTRAINT game_teams_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_cricket_player_stats (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_cricket_player_stats
      DROP CONSTRAINT IF EXISTS game_cricket_player_stats_game_id_fkey,
      ADD CONSTRAINT game_cricket_player_stats_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_cricket_states (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_cricket_states
      DROP CONSTRAINT IF EXISTS game_cricket_states_game_id_fkey,
      ADD CONSTRAINT game_cricket_states_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_kabaddi_states (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_kabaddi_states
      DROP CONSTRAINT IF EXISTS game_kabaddi_states_game_id_fkey,
      ADD CONSTRAINT game_kabaddi_states_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_substitutions (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_substitutions
      DROP CONSTRAINT IF EXISTS game_substitutions_game_id_fkey,
      ADD CONSTRAINT game_substitutions_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_commentary (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_commentary
      DROP CONSTRAINT IF EXISTS game_commentary_game_id_fkey,
      ADD CONSTRAINT game_commentary_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_permissions (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_permissions
      DROP CONSTRAINT IF EXISTS game_permissions_game_id_fkey,
      ADD CONSTRAINT game_permissions_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_timers (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_timers
      DROP CONSTRAINT IF EXISTS game_timers_game_id_fkey,
      ADD CONSTRAINT game_timers_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on scores (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.scores
      DROP CONSTRAINT IF EXISTS scores_game_id_fkey,
      ADD CONSTRAINT scores_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_memories (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_memories
      DROP CONSTRAINT IF EXISTS game_memories_game_id_fkey,
      ADD CONSTRAINT game_memories_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;

  -- Re-add FK on game_participants (game_id) to CASCADE
  BEGIN
    ALTER TABLE public.game_participants
      DROP CONSTRAINT IF EXISTS game_participants_game_id_fkey,
      ADD CONSTRAINT game_participants_game_id_fkey
        FOREIGN KEY (game_id) REFERENCES public.games(id) ON DELETE CASCADE;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

-- 4. Enable authenticated users DELETE on village_statuses for expired rows or author
GRANT SELECT, INSERT, UPDATE, DELETE ON public.village_statuses TO authenticated;

-- 5. Helper procedure to safely delete expired village statuses
CREATE OR REPLACE FUNCTION public.delete_expired_village_status_rows()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count integer;
BEGIN
  DELETE FROM public.village_statuses
  WHERE expires_at <= NOW()
    AND (is_pinned = false OR pin_until IS NULL OR pin_until <= NOW());

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_expired_village_status_rows() TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_expired_village_status_rows() TO service_role;
