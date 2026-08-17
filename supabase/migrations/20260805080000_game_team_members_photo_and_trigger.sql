-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: game_team_members — photo_url + linked_user_id + Cloudinary trigger
-- Applied: 2026-08-05
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Add player photo URL (Cloudinary CDN link)
ALTER TABLE game_team_members
  ADD COLUMN IF NOT EXISTS photo_url TEXT DEFAULT NULL;

-- 2. Add optional link to a village user account
ALTER TABLE game_team_members
  ADD COLUMN IF NOT EXISTS linked_user_id UUID DEFAULT NULL;

-- 3. Index for fast lookup by linked user
CREATE INDEX IF NOT EXISTS idx_game_team_members_linked_user
  ON game_team_members (linked_user_id)
  WHERE linked_user_id IS NOT NULL;

-- 4. Dedicated Cloudinary cleanup trigger for player photos
CREATE OR REPLACE FUNCTION public.on_game_team_member_cloudinary_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_urls text[] := array[]::text[];
BEGIN
  IF (TG_OP = 'DELETE' AND old.photo_url IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND old.photo_url IS NOT NULL AND (new.photo_url IS NULL OR new.photo_url <> old.photo_url)) THEN
    deleted_urls := array_append(deleted_urls, old.photo_url);
  END IF;

  IF deleted_urls IS NOT NULL AND coalesce(array_length(deleted_urls, 1), 0) > 0 THEN
    PERFORM public.request_cloudinary_cleanup(deleted_urls);
  END IF;

  IF TG_OP = 'DELETE' THEN RETURN old; ELSE RETURN new; END IF;
END;
$$;

DROP TRIGGER IF EXISTS tr_game_team_member_cloudinary_cleanup ON public.game_team_members;
CREATE TRIGGER tr_game_team_member_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.game_team_members
  FOR EACH ROW EXECUTE FUNCTION public.on_game_team_member_cloudinary_cleanup();
