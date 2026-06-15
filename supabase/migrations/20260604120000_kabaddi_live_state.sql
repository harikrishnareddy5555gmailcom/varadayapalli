-- =============================================
-- KABADDI LIVE STATE
-- =============================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.game_kabaddi_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.games(id) ON DELETE CASCADE,
  current_raider_member_id uuid REFERENCES public.game_team_members(id) ON DELETE SET NULL,
  current_defender_member_id uuid REFERENCES public.game_team_members(id) ON DELETE SET NULL,
  raid_timer_duration_seconds integer NOT NULL DEFAULT 30,
  raid_timer_started_at timestamptz,
  raid_timer_paused_remaining_seconds integer NOT NULL DEFAULT 30,
  raid_timer_is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT game_kabaddi_states_game_id_unique UNIQUE (game_id)
);

ALTER TABLE public.game_kabaddi_states ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_kabaddi_states TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view kabaddi states" ON public.game_kabaddi_states;
DROP POLICY IF EXISTS "Authorized staff can manage kabaddi states" ON public.game_kabaddi_states;

CREATE POLICY "Authenticated users can view kabaddi states"
  ON public.game_kabaddi_states
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL);

CREATE POLICY "Authorized staff can manage kabaddi states"
  ON public.game_kabaddi_states
  FOR ALL
  TO authenticated
  USING (public.can_update_game_scores(game_id))
  WITH CHECK (public.can_update_game_scores(game_id));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_game_kabaddi_states_updated_at') THEN
    CREATE TRIGGER update_game_kabaddi_states_updated_at
      BEFORE UPDATE ON public.game_kabaddi_states
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'game_kabaddi_states'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.game_kabaddi_states;
  END IF;
END $$;

INSERT INTO public.game_kabaddi_states (game_id)
SELECT id
FROM public.games
WHERE game_type = 'kabaddi'
ON CONFLICT (game_id) DO NOTHING;

COMMIT;
