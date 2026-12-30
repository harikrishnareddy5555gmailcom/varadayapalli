-- Migration: 20260922200000_safe_auxiliary_tables_and_rls.sql
-- Description: Ensures all auxiliary notification and interaction tables exist with valid RLS policies
--              to prevent 404 / 403 errors and eliminate leaking Supabase endpoints in console logs.

-- 1. Comment Likes table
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

DROP POLICY IF EXISTS "Comment likes viewable by authenticated users" ON public.comment_likes;
CREATE POLICY "Comment likes viewable by authenticated users"
  ON public.comment_likes FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can manage own comment likes" ON public.comment_likes;
CREATE POLICY "Users can manage own comment likes"
  ON public.comment_likes FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT ALL ON TABLE public.comment_likes TO authenticated, service_role, anon;

-- 2. Village Notification Settings table
CREATE TABLE IF NOT EXISTS public.village_notification_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    village_id UUID NOT NULL REFERENCES public.villages(id) ON DELETE CASCADE,
    notification_center_enabled BOOLEAN NOT NULL DEFAULT true,
    push_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
    feed_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
    status_notifications_enabled BOOLEAN NOT NULL DEFAULT true,
    feed_display_name TEXT NOT NULL DEFAULT 'Village Updates',
    category_preferences JSONB NOT NULL DEFAULT '{}'::jsonb,
    allow_user_customization BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (village_id)
);

CREATE INDEX IF NOT EXISTS idx_village_notif_settings_village_id ON public.village_notification_settings (village_id);

ALTER TABLE public.village_notification_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Village notification settings are viewable by all members" ON public.village_notification_settings;
CREATE POLICY "Village notification settings are viewable by all members"
  ON public.village_notification_settings FOR SELECT TO authenticated, anon
  USING (true);

DROP POLICY IF EXISTS "Admins can update village notification settings" ON public.village_notification_settings;
CREATE POLICY "Admins can update village notification settings"
  ON public.village_notification_settings FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_roles.user_id = auth.uid()
        AND user_roles.village_id = village_notification_settings.village_id
        AND user_roles.role IN ('admin', 'super_admin', 'moderator')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_roles.user_id = auth.uid()
        AND user_roles.village_id = village_notification_settings.village_id
        AND user_roles.role IN ('admin', 'super_admin', 'moderator')
    )
  );

GRANT ALL ON TABLE public.village_notification_settings TO authenticated, service_role, anon;

-- 3. User Notification Preferences table
CREATE TABLE IF NOT EXISTS public.user_notification_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    village_id UUID REFERENCES public.villages(id) ON DELETE CASCADE,
    in_app_enabled BOOLEAN NOT NULL DEFAULT true,
    push_enabled BOOLEAN NOT NULL DEFAULT true,
    categories JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (user_id, village_id)
);

CREATE INDEX IF NOT EXISTS idx_user_notif_prefs_user_id ON public.user_notification_preferences (user_id);

ALTER TABLE public.user_notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view and manage their own notification preferences" ON public.user_notification_preferences;
CREATE POLICY "Users can view and manage their own notification preferences"
  ON public.user_notification_preferences FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT ALL ON TABLE public.user_notification_preferences TO authenticated, service_role, anon;

-- 4. Event Notification Preferences table
CREATE TABLE IF NOT EXISTS public.event_notification_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    is_muted BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_event_notif_prefs_event_user ON public.event_notification_preferences (event_id, user_id);

ALTER TABLE public.event_notification_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view and manage their own event notification preferences" ON public.event_notification_preferences;
CREATE POLICY "Users can view and manage their own event notification preferences"
  ON public.event_notification_preferences FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

GRANT ALL ON TABLE public.event_notification_preferences TO authenticated, service_role, anon;
