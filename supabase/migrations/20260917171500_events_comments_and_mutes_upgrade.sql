-- Migration: Events, Comments Reply Threading & Per-User Notification Mutes
-- Timestamp: 20260917171500

-- 1. Ensure events end_date column exists
ALTER TABLE public.events
ADD COLUMN IF NOT EXISTS end_date timestamptz;

-- 1b. Helper function to fetch Super Admin and Village Admin user IDs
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

-- 2. Event notification trigger for both INSERT and UPDATE (passing valid UUID)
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

DROP TRIGGER IF EXISTS update_comments_count ON public.comments;

CREATE TRIGGER update_comments_count
  AFTER INSERT OR UPDATE OR DELETE ON public.comments
  FOR EACH ROW EXECUTE FUNCTION public.update_post_comments_count();

-- 4. Recalculate existing posts.comments_count
UPDATE public.posts p
SET comments_count = (
  SELECT COUNT(*)
  FROM public.comments c
  WHERE c.post_id = p.id
    AND (c.is_deleted = false OR c.is_deleted IS NULL)
);

-- 5. RLS policies for events management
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

-- 6. Add parent_id column to comments for Instagram-style nested replies
ALTER TABLE public.comments
ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.comments(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_comments_parent_id ON public.comments (parent_id);

-- 7. User-isolated event notification mutes table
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

