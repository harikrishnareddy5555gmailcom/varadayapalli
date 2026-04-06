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
