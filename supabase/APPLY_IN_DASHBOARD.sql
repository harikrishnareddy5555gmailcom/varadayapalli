-- ═══════════════════════════════════════════════════════════════════════════
-- HIGH-PERFORMANCE DATABASE INDEXES & REALTIME SYNC — Run in Supabase SQL Editor
-- Ensures sub-millisecond query execution under heavy multi-user concurrent load.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. High-speed score timeline index
CREATE INDEX IF NOT EXISTS idx_scores_game_timestamp
  ON public.scores (game_id, timestamp DESC);

-- 2. Fast multi-user permission verification index
CREATE INDEX IF NOT EXISTS idx_game_permissions_lookup
  ON public.game_permissions (game_id, user_id);

-- 3. Fast team lookup index
CREATE INDEX IF NOT EXISTS idx_game_teams_game
  ON public.game_teams (game_id);

-- 4. Fast Kabaddi match state lookup index
CREATE INDEX IF NOT EXISTS idx_game_kabaddi_states_game
  ON public.game_kabaddi_states (game_id);

-- 5. Add is_playing, out_timestamp, photo_url, linked_user_id to game_team_members
ALTER TABLE public.game_team_members
  ADD COLUMN IF NOT EXISTS is_playing BOOLEAN DEFAULT true;

ALTER TABLE public.game_team_members
  ADD COLUMN IF NOT EXISTS out_timestamp TIMESTAMPTZ DEFAULT NULL;

ALTER TABLE public.game_team_members
  ADD COLUMN IF NOT EXISTS photo_url TEXT DEFAULT NULL;

ALTER TABLE public.game_team_members
  ADD COLUMN IF NOT EXISTS linked_user_id UUID DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_game_team_members_playing
  ON public.game_team_members (game_id, is_playing);

CREATE INDEX IF NOT EXISTS idx_game_team_members_linked_user
  ON public.game_team_members (linked_user_id)
  WHERE linked_user_id IS NOT NULL;

-- 6. Ensure RLS policies on game_kabaddi_states allow authenticated updates
ALTER TABLE public.game_kabaddi_states ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.game_kabaddi_states TO authenticated;

DROP POLICY IF EXISTS "Allow authenticated to manage kabaddi states" ON public.game_kabaddi_states;
CREATE POLICY "Allow authenticated to manage kabaddi states"
  ON public.game_kabaddi_states
  FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public select kabaddi states" ON public.game_kabaddi_states;
CREATE POLICY "Allow public select kabaddi states"
  ON public.game_kabaddi_states
  FOR SELECT
  TO public
  USING (true);
