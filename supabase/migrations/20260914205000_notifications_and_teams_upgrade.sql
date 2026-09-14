-- ============================================================================
-- MIGRATION: 20260914205000_notifications_and_teams_upgrade.sql
-- Description: Adds notifications_enabled to team_members, adds RLS policy,
--              adds get_event_admin_recipients, and adds trigger for event creation alerts.
-- ============================================================================

-- 1. ADD notifications_enabled COLUMN TO team_members
ALTER TABLE public.team_members
ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT true;

-- Ensure RLS allows members to update their own team notification preferences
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

-- 2. HELPER FUNCTION TO GET EVENT ADMIN RECIPIENTS (Super Admins + Village Admins)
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

-- 3. TRIGGER TO NOTIFY ADMINS WHEN A NEW EVENT IS CREATED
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
