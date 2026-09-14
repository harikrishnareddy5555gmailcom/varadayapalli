-- ============================================================================
-- Migration: 20260810120000_vme_media_enhancements.sql
-- Description: Adds media metadata columns to game_memories to support VME
--              video compression (file_size, duration, media_type).
-- ============================================================================

-- 1. Enhance game_memories with media metadata columns
ALTER TABLE public.game_memories
  ADD COLUMN IF NOT EXISTS media_type TEXT NOT NULL DEFAULT 'image',
  ADD COLUMN IF NOT EXISTS file_size BIGINT,
  ADD COLUMN IF NOT EXISTS duration DOUBLE PRECISION;

-- 2. Add check constraint to ensure media_type is either 'image' or 'video'
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'game_memories_media_type_check'
      AND conrelid = 'public.game_memories'::regclass
  ) THEN
    ALTER TABLE public.game_memories
      ADD CONSTRAINT game_memories_media_type_check
      CHECK (media_type IN ('image', 'video'));
  END IF;
END $$;

-- 3. Create index on media_type for filtered queries
CREATE INDEX IF NOT EXISTS game_memories_media_type_idx
  ON public.game_memories (game_id, media_type);

-- 4. Comment on columns for schema documentation
COMMENT ON COLUMN public.game_memories.media_type IS 'Media type indicator: image or video';
COMMENT ON COLUMN public.game_memories.file_size IS 'Processed / compressed file size in bytes';
COMMENT ON COLUMN public.game_memories.duration IS 'Video duration in seconds (null for images)';
