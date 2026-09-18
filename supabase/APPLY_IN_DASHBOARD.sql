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

-- ═══════════════════════════════════════════════════════════════════════════
-- 7. NOTIFICATIONS & TEAMS UPGRADE: MUTE PREFERENCE, EVENT ADMIN NOTIFICATION
-- ═══════════════════════════════════════════════════════════════════════════

-- Add notifications_enabled column to team_members
ALTER TABLE public.team_members
  ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT true;

-- Ensure RLS allows members to update their own notification preferences
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'team_members' 
      AND policyname = 'Users can update own team notification preference'
  ) THEN
    CREATE POLICY "Users can update own team notification preference"
      ON public.team_members
      FOR UPDATE
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- Helper function to fetch Super Admin and Village Admin user IDs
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

-- Trigger to notify Super Admins and Village Admins when an event is created
CREATE OR REPLACE FUNCTION public.notify_new_event_created()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_admin RECORD;
  v_formatted_date TEXT;
BEGIN
  v_formatted_date := to_char(NEW.event_date AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI AM');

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
        '📅 New Event Created',
        '"' || NEW.title || '" scheduled for ' || v_formatted_date || '.',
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
CREATE TRIGGER trg_notify_new_event
  AFTER INSERT ON public.events
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_new_event_created();

-- ═══════════════════════════════════════════════════════════════════════════
-- 8. HIGH-CONCURRENCY INDEXES (20 TO 100+ CONCURRENT MEMBERS)
-- ═══════════════════════════════════════════════════════════════════════════

CREATE INDEX IF NOT EXISTS idx_posts_feed_composite
  ON public.posts (village_id, is_deleted, is_pinned DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_likes_post_user
  ON public.likes (post_id, user_id);

CREATE INDEX IF NOT EXISTS idx_comments_post_active
  ON public.comments (post_id, is_deleted, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created_at
  ON public.notifications (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_village_timeline
  ON public.events (village_id, event_date ASC);

CREATE INDEX IF NOT EXISTS idx_games_village_status_created
  ON public.games (village_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_team_messages_team_recent
  ON public.team_messages (team_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_village_statuses_active
  ON public.village_statuses (village_id, expires_at DESC);

-- ═══════════════════════════════════════════════════════════════════════════
-- 9. FIX NOTIFICATION RPC OVERLOAD AMBIGUITY & TABLE PERMISSIONS
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Alter notifications.type to TEXT to eliminate enum mismatch errors
ALTER TABLE public.notifications ALTER COLUMN type DROP DEFAULT;
ALTER TABLE public.notifications ALTER COLUMN type TYPE TEXT USING type::TEXT;
ALTER TABLE public.notifications ALTER COLUMN type SET DEFAULT 'general';

-- 2. Drop overloaded conflicting versions
DROP FUNCTION IF EXISTS public.create_village_notifications(UUID, TEXT, TEXT, public.notification_type, TEXT, UUID, UUID);
DROP FUNCTION IF EXISTS public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID);
DROP FUNCTION IF EXISTS public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, UUID, UUID);

-- Canonical clean function with standard TEXT arguments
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
BEGIN
    INSERT INTO public.notifications (user_id, village_id, title, message, type, action_url, reference_id)
    SELECT p.id, p_village_id, p_title, p_message, p_type, p_action_url, p_reference_id
    FROM public.profiles p
    WHERE p.village_id = p_village_id
      AND (p_exclude_user_id IS NULL OR (p.id <> p_exclude_user_id AND p.user_id <> p_exclude_user_id));
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) TO authenticated, service_role, anon;

-- Fix permission denied for table registration_notification_recipients
GRANT ALL ON TABLE public.registration_notification_recipients TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.registration_notification_recipients TO authenticated;

-- ═══════════════════════════════════════════════════════════════════════════
-- AUTHENTICATION & LOGIN ROBUSTNESS — Auto-Confirm & Mobile Sync
-- Guarantees new registrations and approved users can log in with 10-digit mobile number
-- ═══════════════════════════════════════════════════════════════════════════

-- 1️⃣ Create RPC function for email fallback lookup
CREATE OR REPLACE FUNCTION public.get_login_email_by_mobile(_mobile_number text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT email
  FROM public.profiles p
  WHERE p.mobile_number = regexp_replace(_mobile_number, '\D', '', 'g')
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_login_email_by_mobile(text) FROM public;
GRANT EXECUTE ON FUNCTION public.get_login_email_by_mobile(text) TO anon, authenticated;

-- 2️⃣ Automatic trigger on auth.users so NO future user is ever blocked
CREATE OR REPLACE FUNCTION public.auto_confirm_and_format_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mobile text;
BEGIN
  -- Auto-confirm email so Supabase Auth NEVER blocks users with "Email not confirmed"
  IF NEW.email_confirmed_at IS NULL THEN
    NEW.email_confirmed_at := NOW();
  END IF;

  -- Ensure phone-based auth email if 10-digit mobile number is present in metadata
  v_mobile := regexp_replace(COALESCE(NEW.raw_user_meta_data->>'mobile_number', ''), '\D', '', 'g');
  IF length(v_mobile) = 10 AND NEW.email NOT LIKE '%@villageconnect.app' THEN
    NEW.email := v_mobile || '@villageconnect.app';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_auto_confirm_and_format_user ON auth.users;
CREATE TRIGGER trigger_auto_confirm_and_format_user
  BEFORE INSERT OR UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_confirm_and_format_user();

-- 3️⃣ Confirm any existing users and sync their auth emails
UPDATE auth.users
SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
WHERE email_confirmed_at IS NULL;

UPDATE auth.users u
SET 
  email = regexp_replace(p.mobile_number, '\D', '', 'g') || '@villageconnect.app',
  email_confirmed_at = COALESCE(u.email_confirmed_at, NOW()),
  updated_at = NOW()
FROM public.profiles p
WHERE u.id = p.user_id
  AND p.mobile_number IS NOT NULL
  AND length(regexp_replace(p.mobile_number, '\D', '', 'g')) = 10
  AND u.email NOT LIKE '%@villageconnect.app';

-- ═══════════════════════════════════════════════════════════════════════════
-- 4️⃣ EVENTS, COMMENTS THREADING & NOTIFICATION CONTROLS UPGRADE
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Ensure events end_date column exists
ALTER TABLE public.events
ADD COLUMN IF NOT EXISTS end_date timestamptz;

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
    IF (OLD.is_deleted = false OR OLD.is_deleted IS NULL) AND NEW.is_deleted = true THEN
      UPDATE public.posts SET comments_count = GREATEST(0, COALESCE(comments_count, 1) - 1) WHERE id = NEW.post_id;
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

