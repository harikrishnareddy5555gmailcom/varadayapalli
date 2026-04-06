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
