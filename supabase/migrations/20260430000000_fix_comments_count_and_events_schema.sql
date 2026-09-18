-- Migration: Fix Comments Count Trigger and Events end_date
-- Description:
-- 1. Ensure events table has end_date column.
-- 2. Update post comments count trigger to handle soft-deletes (is_deleted = true) properly.
-- 3. Recalculate existing posts comments_count to only count non-deleted comments.

-- 1. Ensure events end_date exists
ALTER TABLE public.events
ADD COLUMN IF NOT EXISTS end_date timestamptz;

-- 2. Update function to update comments count on INSERT, DELETE, and UPDATE (soft-delete)
CREATE OR REPLACE FUNCTION public.update_post_comments_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.is_deleted = false OR NEW.is_deleted IS NULL THEN
      UPDATE public.posts SET comments_count = COALESCE(comments_count, 0) + 1 WHERE id = NEW.post_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.is_deleted = false OR OLD.is_deleted IS NULL THEN
      UPDATE public.posts SET comments_count = GREATEST(0, COALESCE(comments_count, 1) - 1) WHERE id = OLD.post_id;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Soft-delete: transitioned from not deleted to deleted
    IF (OLD.is_deleted = false OR OLD.is_deleted IS NULL) AND NEW.is_deleted = true THEN
      UPDATE public.posts SET comments_count = GREATEST(0, COALESCE(comments_count, 1) - 1) WHERE id = NEW.post_id;
    -- Restored: transitioned from deleted to not deleted
    ELSIF OLD.is_deleted = true AND (NEW.is_deleted = false OR NEW.is_deleted IS NULL) THEN
      UPDATE public.posts SET comments_count = COALESCE(comments_count, 0) + 1 WHERE id = NEW.post_id;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Drop and recreate trigger to listen to UPDATE as well as INSERT and DELETE
DROP TRIGGER IF EXISTS update_comments_count ON public.comments;

CREATE TRIGGER update_comments_count
  AFTER INSERT OR UPDATE OR DELETE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.update_post_comments_count();

-- 3. Synchronize existing posts.comments_count with actual non-deleted comments count
UPDATE public.posts p
SET comments_count = (
  SELECT COUNT(*)
  FROM public.comments c
  WHERE c.post_id = p.id
    AND (c.is_deleted = false OR c.is_deleted IS NULL)
);
