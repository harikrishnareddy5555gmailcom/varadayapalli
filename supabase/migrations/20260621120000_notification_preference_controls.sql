BEGIN;

ALTER TABLE public.village_notification_settings
  ADD COLUMN IF NOT EXISTS category_preferences jsonb NOT NULL DEFAULT '{
    "feed": {"inApp": true, "push": true},
    "status": {"inApp": true, "push": true},
    "comments": {"inApp": true, "push": true},
    "polls": {"inApp": true, "push": true},
    "complaints": {"inApp": true, "push": true},
    "events": {"inApp": true, "push": true},
    "projects": {"inApp": true, "push": true},
    "app_updates": {"inApp": true, "push": true},
    "registrations": {"inApp": true, "push": true},
    "emergency": {"inApp": true, "push": true},
    "general": {"inApp": true, "push": true}
  }'::jsonb,
  ADD COLUMN IF NOT EXISTS allow_user_customization boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.user_notification_preferences (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  village_id uuid NOT NULL REFERENCES public.villages(id) ON DELETE CASCADE,
  in_app_notifications_enabled boolean NOT NULL DEFAULT true,
  push_notifications_enabled boolean NOT NULL DEFAULT true,
  category_preferences jsonb NOT NULL DEFAULT '{
    "feed": {"inApp": true, "push": true},
    "status": {"inApp": true, "push": true},
    "comments": {"inApp": true, "push": true},
    "polls": {"inApp": true, "push": true},
    "complaints": {"inApp": true, "push": true},
    "events": {"inApp": true, "push": true},
    "projects": {"inApp": true, "push": true},
    "app_updates": {"inApp": true, "push": true},
    "registrations": {"inApp": true, "push": true},
    "emergency": {"inApp": true, "push": true},
    "general": {"inApp": true, "push": true}
  }'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, village_id)
);

ALTER TABLE public.user_notification_preferences ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_notification_preferences TO authenticated;

DROP POLICY IF EXISTS "Users can view own notification preferences" ON public.user_notification_preferences;
DROP POLICY IF EXISTS "Users can manage own notification preferences" ON public.user_notification_preferences;
DROP POLICY IF EXISTS "Super admins can view notification preferences" ON public.user_notification_preferences;

CREATE POLICY "Users can view own notification preferences"
  ON public.user_notification_preferences
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can manage own notification preferences"
  ON public.user_notification_preferences
  FOR ALL
  TO authenticated
  USING (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.village_notification_settings vns
      WHERE vns.village_id = user_notification_preferences.village_id
        AND vns.allow_user_customization = true
    )
  )
  WITH CHECK (
    auth.uid() = user_id
    AND EXISTS (
      SELECT 1
      FROM public.village_notification_settings vns
      WHERE vns.village_id = user_notification_preferences.village_id
        AND vns.allow_user_customization = true
    )
  );

CREATE POLICY "Super admins can view notification preferences"
  ON public.user_notification_preferences
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.notification_category(
  p_type public.notification_type,
  p_action_url text,
  p_title text,
  p_message text
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  action text := coalesce(p_action_url, '');
  combined text := lower(coalesce(p_title, '') || ' ' || coalesce(p_message, ''));
BEGIN
  IF p_type = 'emergency' THEN RETURN 'emergency'; END IF;
  IF p_type = 'comment' THEN RETURN 'comments'; END IF;
  IF p_type = 'complaint_update' OR action LIKE '%/complaints%' THEN RETURN 'complaints'; END IF;
  IF p_type = 'project_update' OR action LIKE '%/projects%' THEN RETURN 'projects'; END IF;
  IF p_type = 'event' OR action LIKE '%/events%' THEN RETURN 'events'; END IF;
  IF combined LIKE '%registration%' THEN RETURN 'registrations'; END IF;
  IF action LIKE '%/polls%' THEN RETURN 'polls'; END IF;
  IF action LIKE '%status=%' THEN RETURN 'status'; END IF;
  IF action ~* '^https?://' OR action LIKE '%.apk' OR action LIKE '%/app-releases/%' THEN RETURN 'app_updates'; END IF;
  IF p_type = 'announcement' OR action LIKE '%/feed%' THEN RETURN 'feed'; END IF;
  RETURN 'general';
END;
$$;

CREATE OR REPLACE FUNCTION public.notification_preference_enabled(
  p_preferences jsonb,
  p_category text,
  p_channel text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce((p_preferences -> p_category ->> p_channel)::boolean, true);
$$;

CREATE OR REPLACE FUNCTION public.create_village_notifications(
  p_village_id UUID,
  p_title TEXT,
  p_message TEXT,
  p_type public.notification_type DEFAULT 'general',
  p_action_url TEXT DEFAULT NULL,
  p_reference_id UUID DEFAULT NULL,
  p_exclude_user_id UUID DEFAULT auth.uid()
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  inserted_count INTEGER := 0;
  category TEXT := public.notification_category(p_type, p_action_url, p_title, p_message);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE user_id = auth.uid()
      AND village_id = p_village_id
      AND status = 'active'
  ) AND NOT (
    public.has_role(auth.uid(), 'super_admin') OR
    public.has_role(auth.uid(), 'admin') OR
    public.has_role(auth.uid(), 'moderator')
  ) THEN
    RAISE EXCEPTION 'Not allowed to notify this village';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.village_notification_settings vns
    WHERE vns.village_id = p_village_id
      AND (
        vns.notification_center_enabled = false
        OR public.notification_preference_enabled(vns.category_preferences, category, 'inApp') = false
      )
  ) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notifications (user_id, village_id, title, message, type, reference_id, action_url)
  SELECT
    profiles.user_id,
    p_village_id,
    p_title,
    p_message,
    p_type,
    p_reference_id,
    p_action_url
  FROM public.profiles
  LEFT JOIN public.user_notification_preferences unp
    ON unp.user_id = profiles.user_id
    AND unp.village_id = p_village_id
  WHERE profiles.village_id = p_village_id
    AND profiles.status = 'active'
    AND (p_exclude_user_id IS NULL OR profiles.user_id <> p_exclude_user_id)
    AND coalesce(unp.in_app_notifications_enabled, true) = true
    AND public.notification_preference_enabled(coalesce(unp.category_preferences, '{}'::jsonb), category, 'inApp') = true;

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_user_notification_preferences_updated_at') THEN
    CREATE TRIGGER update_user_notification_preferences_updated_at
      BEFORE UPDATE ON public.user_notification_preferences
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'user_notification_preferences'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notification_preferences;
  END IF;
END $$;

COMMIT;
