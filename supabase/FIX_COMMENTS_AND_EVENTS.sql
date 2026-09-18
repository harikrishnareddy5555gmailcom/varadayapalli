-- ==============================================================================
-- VILLAGE CONNECT HUB: FIX ALL EVENTS, NOTIFICATIONS & COMMENTS IN SUPABASE
-- ==============================================================================
-- Copy and paste this script into your Supabase Dashboard -> SQL Editor -> Run
-- 
-- This script fixes:
-- 1. Events creation and update notifications:
--    Handles both INSERT and UPDATE on public.events, passing valid UUID.
-- 2. Ensures 'end_date' column exists on public.events.
-- 3. Comments count bug: Updates comments trigger so that soft-deleting a comment
--    (is_deleted = true) decrements posts.comments_count, and restores increment it.
-- 4. Recalculates and fixes any existing comments_count mismatches on all posts.
-- 5. RLS permissions: Ensures admins and event creators can update and manage events.
-- 6. Adds 'parent_id' column to public.comments for Instagram-style reply hierarchy.
-- 7. Creates 'event_notification_mutes' table so each user can independently turn off
--    notifications for specific events without affecting other users.
-- ==============================================================================

-- 1. Ensure events end_date column exists
ALTER TABLE public.events
ADD COLUMN IF NOT EXISTS end_date timestamptz;

-- 1b. Helper function to fetch Super Admin and Village Admin user IDs for notifications
CREATE OR REPLACE FUNCTION public.get_event_admin_recipients(p_village_id UUID)
RETURNS TABLE (user_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT DISTINCT ur.user_id
  FROM public.user_roles ur
  WHERE ur.role = 'super_admin'
     OR (ur.role = 'admin' AND (ur.village_id IS NULL OR ur.village_id = p_village_id));
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_event_admin_recipients(UUID) TO authenticated;

-- 2. Fix the event notification trigger (handles both INSERT and UPDATE)
CREATE OR REPLACE FUNCTION public.notify_event_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_admin RECORD;
  v_formatted_date TEXT;
  v_title TEXT;
  v_msg TEXT;
BEGIN
  v_formatted_date := to_char(NEW.event_date AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM');

  IF TG_OP = 'INSERT' THEN
    v_title := '📅 New Event Created';
    v_msg := '"' || NEW.title || '" scheduled for ' || v_formatted_date || '.';
  ELSIF TG_OP = 'UPDATE' THEN
    IF (OLD.title IS DISTINCT FROM NEW.title)
       OR (OLD.event_date IS DISTINCT FROM NEW.event_date)
       OR (OLD.end_date IS DISTINCT FROM NEW.end_date)
       OR (OLD.location_tag IS DISTINCT FROM NEW.location_tag) THEN
      v_title := '⏰ Event Updated';
      v_msg := '"' || NEW.title || '" updated to ' || v_formatted_date || '.';
    ELSE
      RETURN NEW;
    END IF;
  END IF;

  FOR v_admin IN SELECT * FROM public.get_event_admin_recipients(NEW.village_id) LOOP
    IF v_admin.user_id <> NEW.created_by THEN
      INSERT INTO public.notifications (
        user_id,
        village_id,
        title,
        message,
        type,
        action_url,
        reference_id
      ) VALUES (
        v_admin.user_id,
        NEW.village_id,
        v_title,
        v_msg,
        'event',
        '/events',
        NEW.id
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

-- Ensure the trigger is active on public.events for INSERT and UPDATE
DROP TRIGGER IF EXISTS trg_notify_new_event ON public.events;
DROP TRIGGER IF EXISTS notify_new_event_created ON public.events;
DROP TRIGGER IF EXISTS trg_notify_event_changes ON public.events;

CREATE TRIGGER trg_notify_event_changes
  AFTER INSERT OR UPDATE ON public.events
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_event_changes();

-- 3. Update comments count trigger to handle soft-deletes and restores
ALTER TABLE public.comments
ADD COLUMN IF NOT EXISTS is_deleted boolean DEFAULT false;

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

-- 4. Recalculate existing posts.comments_count to only count non-deleted comments
UPDATE public.posts p
SET comments_count = (
  SELECT COUNT(*)
  FROM public.comments c
  WHERE c.post_id = p.id
    AND (c.is_deleted = false OR c.is_deleted IS NULL)
);

-- 5. Ensure admins and event creators can update/manage events without RLS blocking
DROP POLICY IF EXISTS "Admins can manage events" ON public.events;
DROP POLICY IF EXISTS "Creators and admins can manage events" ON public.events;

CREATE POLICY "Creators and admins can manage events" ON public.events
  FOR ALL TO authenticated
  USING (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role) OR
    created_by = auth.uid()
  )
  WITH CHECK (
    has_role(auth.uid(), 'super_admin'::app_role) OR
    has_role(auth.uid(), 'admin'::app_role) OR
    has_role(auth.uid(), 'moderator'::app_role) OR
    created_by = auth.uid()
  );

-- 6. Ensure comments parent_id column exists for Instagram-style nested replies
ALTER TABLE public.comments
ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_comments_parent_id ON public.comments (parent_id);

-- 7. User-isolated event notification mutes (individual users can mute an event without affecting anyone else)
CREATE TABLE IF NOT EXISTS public.event_notification_mutes (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  created_at timestamptz DEFAULT now(),
  PRIMARY KEY (user_id, event_id)
);

ALTER TABLE public.event_notification_mutes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage their own event mutes" ON public.event_notification_mutes;

CREATE POLICY "Users can manage their own event mutes"
  ON public.event_notification_mutes
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 8. Fix create_village_notifications RPC (safely converts TEXT reference_id to UUID)
CREATE OR REPLACE FUNCTION public.create_village_notifications(
    p_village_id UUID,
    p_title TEXT,
    p_message TEXT,
    p_type TEXT DEFAULT 'general',
    p_action_url TEXT DEFAULT NULL,
    p_reference_id TEXT DEFAULT NULL,
    p_exclude_user_id UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_ref_id UUID := NULL;
BEGIN
    IF p_reference_id IS NOT NULL AND p_reference_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_ref_id := p_reference_id::uuid;
    END IF;

    INSERT INTO public.notifications (user_id, village_id, title, message, type, action_url, reference_id)
    SELECT p.id, p_village_id, p_title, p_message, p_type, p_action_url, v_ref_id
    FROM public.profiles p
    WHERE p.village_id = p_village_id
      AND (p_exclude_user_id IS NULL OR (p.id <> p_exclude_user_id AND p.user_id <> p_exclude_user_id));
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) TO authenticated, service_role, anon;

-- 9. Ensure event_rsvps table exists so RSVP queries never return 404
CREATE TABLE IF NOT EXISTS public.event_rsvps (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    status TEXT DEFAULT 'attending',
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (event_id, user_id)
);

ALTER TABLE public.event_rsvps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can manage own RSVPs" ON public.event_rsvps;
CREATE POLICY "Anyone authenticated can manage own RSVPs"
  ON public.event_rsvps FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 10. Comment Likes table (allows users to like/unlike comments and preserves them on refresh)
CREATE TABLE IF NOT EXISTS public.comment_likes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comment_id UUID NOT NULL REFERENCES public.comments(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment_id ON public.comment_likes (comment_id);
CREATE INDEX IF NOT EXISTS idx_comment_likes_user_id ON public.comment_likes (user_id);

ALTER TABLE public.comment_likes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Comment likes are viewable by authenticated users" ON public.comment_likes;
CREATE POLICY "Comment likes are viewable by authenticated users"
  ON public.comment_likes FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can manage own comment likes" ON public.comment_likes;
CREATE POLICY "Users can manage own comment likes"
  ON public.comment_likes FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT ALL ON TABLE public.comment_likes TO authenticated, service_role, anon;

-- 11. Memory Comment Likes table
CREATE TABLE IF NOT EXISTS public.memory_comment_likes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comment_id UUID NOT NULL REFERENCES public.memory_comments(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_mem_comment_likes_comment_id ON public.memory_comment_likes (comment_id);
CREATE INDEX IF NOT EXISTS idx_mem_comment_likes_user_id ON public.memory_comment_likes (user_id);
ALTER TABLE public.memory_comment_likes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Memory comment likes viewable by all" ON public.memory_comment_likes;
CREATE POLICY "Memory comment likes viewable by all" ON public.memory_comment_likes FOR SELECT USING (true);
DROP POLICY IF EXISTS "Users can manage own memory comment likes" ON public.memory_comment_likes;
CREATE POLICY "Users can manage own memory comment likes" ON public.memory_comment_likes FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
GRANT ALL ON TABLE public.memory_comment_likes TO authenticated, service_role, anon;

-- 12. Discussion Reply Likes table
CREATE TABLE IF NOT EXISTS public.discussion_reply_likes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reply_id UUID NOT NULL REFERENCES public.discussion_replies(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (reply_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_disc_reply_likes_reply_id ON public.discussion_reply_likes (reply_id);
CREATE INDEX IF NOT EXISTS idx_disc_reply_likes_user_id ON public.discussion_reply_likes (user_id);
ALTER TABLE public.discussion_reply_likes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Discussion reply likes viewable by all" ON public.discussion_reply_likes;
CREATE POLICY "Discussion reply likes viewable by all" ON public.discussion_reply_likes FOR SELECT USING (true);
DROP POLICY IF EXISTS "Users can manage own discussion reply likes" ON public.discussion_reply_likes;
CREATE POLICY "Users can manage own discussion reply likes" ON public.discussion_reply_likes FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
GRANT ALL ON TABLE public.discussion_reply_likes TO authenticated, service_role, anon;



