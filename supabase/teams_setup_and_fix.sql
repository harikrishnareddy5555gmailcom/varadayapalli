-- ============================================================================
-- VILLAGE CONNECT HUB: TEAMS & NOTIFICATIONS COMPLETE BACKEND SETUP
-- ============================================================================

-- 1. Helper Function: Is Super Admin Check
CREATE OR REPLACE FUNCTION public.is_super_admin(_user_id UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = _user_id
      AND role = 'super_admin'
  );
$$;

-- 2. Helper Function: Get Super Admin IDs
CREATE OR REPLACE FUNCTION public.get_super_admin_ids()
RETURNS TABLE (user_id UUID)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT user_id FROM public.user_roles WHERE role = 'super_admin';
$$;

-- 3. Ensure all Teams Tables exist with correct foreign keys & ON DELETE CASCADE
CREATE TABLE IF NOT EXISTS public.teams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    village_id UUID REFERENCES public.villages(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT,
    category TEXT NOT NULL DEFAULT 'General',
    privacy TEXT NOT NULL DEFAULT 'public', -- 'public', 'private', 'secret'
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT true,
    is_pinned BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    role_in_team TEXT NOT NULL DEFAULT 'member', -- 'leader', 'co-leader', 'member'
    notifications_enabled BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(team_id, user_id)
);

ALTER TABLE public.team_members
    ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.team_tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    assigned_to UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT,
    priority TEXT NOT NULL DEFAULT 'medium', -- 'low', 'medium', 'high'
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'in_progress', 'completed', 'blocked'
    due_date TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_task_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id UUID REFERENCES public.team_tasks(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_announcements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    content TEXT NOT NULL,
    is_urgent BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    uploader_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    media_url TEXT NOT NULL,
    media_type TEXT NOT NULL DEFAULT 'image', -- 'image', 'video'
    caption TEXT,
    file_name TEXT,
    file_size BIGINT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_polls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    question TEXT NOT NULL,
    options JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_closed BOOLEAN DEFAULT false,
    ends_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_poll_votes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    poll_id UUID REFERENCES public.team_polls(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    option_id TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(poll_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.team_join_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'approved', 'denied'
    reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(team_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.team_activity_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    team_id UUID REFERENCES public.teams(id) ON DELETE CASCADE,
    actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    target_label TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

-- 4. Ensure Notifications Tables & RPC Exist
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    village_id UUID REFERENCES public.villages(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT NOT NULL DEFAULT 'general',
    action_url TEXT,
    reference_id TEXT,
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.village_notification_settings (
    village_id UUID PRIMARY KEY REFERENCES public.villages(id) ON DELETE CASCADE,
    notification_center_enabled BOOLEAN DEFAULT true,
    push_notifications_enabled BOOLEAN DEFAULT true,
    feed_notifications_enabled BOOLEAN DEFAULT true,
    status_notifications_enabled BOOLEAN DEFAULT true,
    category_preferences JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_notification_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    village_id UUID REFERENCES public.villages(id) ON DELETE CASCADE,
    in_app_notifications_enabled BOOLEAN DEFAULT true,
    push_notifications_enabled BOOLEAN DEFAULT true,
    category_preferences JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(user_id, village_id)
);

-- RPC Stored Procedure: Broadcast Notification to Village Residents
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

-- 5. Create Performance Indexes
CREATE INDEX IF NOT EXISTS idx_teams_village_id ON public.teams(village_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team_id ON public.team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user_id ON public.team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_team_tasks_team_id ON public.team_tasks(team_id);
CREATE INDEX IF NOT EXISTS idx_team_messages_team_id ON public.team_messages(team_id);
CREATE INDEX IF NOT EXISTS idx_team_media_team_id ON public.team_media(team_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);

-- 6. Enable RLS on All Tables
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_join_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.village_notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_notification_preferences ENABLE ROW LEVEL SECURITY;

-- 7. Super Admin & Authenticated User RLS Policies
DO $$ 
DECLARE
    tbl text;
BEGIN
    FOR tbl IN 
        SELECT unnest(ARRAY[
            'teams', 'team_members', 'team_tasks', 'team_task_comments',
            'team_announcements', 'team_media', 'team_messages', 'team_polls',
            'team_poll_votes', 'team_join_requests', 'team_activity_log',
            'notifications', 'village_notification_settings', 'user_notification_preferences'
        ])
    LOOP
        -- Super Admin Unrestricted All Access
        EXECUTE format('DROP POLICY IF EXISTS "Super Admin full access for %I" ON public.%I', tbl, tbl);
        EXECUTE format('CREATE POLICY "Super Admin full access for %I" ON public.%I FOR ALL USING (public.is_super_admin(auth.uid())) WITH CHECK (public.is_super_admin(auth.uid()))', tbl, tbl);

        -- Public/Member Select Policy
        EXECUTE format('DROP POLICY IF EXISTS "Public select for %I" ON public.%I', tbl, tbl);
        EXECUTE format('CREATE POLICY "Public select for %I" ON public.%I FOR SELECT USING (true)', tbl, tbl);
        
        -- Authenticated Insert Policy
        EXECUTE format('DROP POLICY IF EXISTS "Authenticated insert for %I" ON public.%I', tbl, tbl);
        EXECUTE format('CREATE POLICY "Authenticated insert for %I" ON public.%I FOR INSERT WITH CHECK (auth.role() = ''authenticated'')', tbl, tbl);
        
        -- Authenticated Update Policy
        EXECUTE format('DROP POLICY IF EXISTS "Authenticated update for %I" ON public.%I', tbl, tbl);
        EXECUTE format('CREATE POLICY "Authenticated update for %I" ON public.%I FOR UPDATE USING (auth.role() = ''authenticated'')', tbl, tbl);
        
        -- Authenticated Delete Policy
        EXECUTE format('DROP POLICY IF EXISTS "Authenticated delete for %I" ON public.%I', tbl, tbl);
        EXECUTE format('CREATE POLICY "Authenticated delete for %I" ON public.%I FOR DELETE USING (auth.role() = ''authenticated'')', tbl, tbl);
    END LOOP;
END $$;

-- 8. Team Member Notification Preference Policy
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

-- 9. Helper Function to Get Event Admin Recipients (Super Admins + Village Admins)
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

-- 10. Trigger to Notify Admins When a New Event is Created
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
        NEW.id::text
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

