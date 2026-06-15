-- =============================================
-- VILLAGE NOTIFICATION SETTINGS
-- =============================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.village_notification_settings (
  village_id uuid PRIMARY KEY REFERENCES public.villages(id) ON DELETE CASCADE,
  notification_center_enabled boolean NOT NULL DEFAULT true,
  push_notifications_enabled boolean NOT NULL DEFAULT true,
  feed_notifications_enabled boolean NOT NULL DEFAULT true,
  status_notifications_enabled boolean NOT NULL DEFAULT true,
  feed_display_name text NOT NULL DEFAULT 'Village Feed',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.village_notification_settings ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.village_notification_settings TO authenticated;

DROP POLICY IF EXISTS "Authenticated users can view village notification settings" ON public.village_notification_settings;
DROP POLICY IF EXISTS "Super admins can manage village notification settings" ON public.village_notification_settings;

CREATE POLICY "Authenticated users can view village notification settings"
  ON public.village_notification_settings
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.village_id = village_notification_settings.village_id
    )
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  );

CREATE POLICY "Super admins can manage village notification settings"
  ON public.village_notification_settings
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::public.app_role));

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_village_notification_settings_updated_at') THEN
    CREATE TRIGGER update_village_notification_settings_updated_at
      BEFORE UPDATE ON public.village_notification_settings
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'village_notification_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.village_notification_settings;
  END IF;
END $$;

INSERT INTO public.village_notification_settings (village_id)
SELECT id
FROM public.villages
ON CONFLICT (village_id) DO NOTHING;

COMMIT;
