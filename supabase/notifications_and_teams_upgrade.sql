-- =============================================================================
-- NOTIFICATIONS AND TEAMS UPGRADE MIGRATION
-- Run this in your Supabase Dashboard -> SQL Editor
-- =============================================================================

-- 1. Add team-level notification toggle to team_members
ALTER TABLE public.team_members
ADD COLUMN IF NOT EXISTS notifications_enabled boolean NOT NULL DEFAULT true;

-- 2. Allow users to update their own team member notification preferences
DROP POLICY IF EXISTS "Users can update their own team member preferences" ON public.team_members;

CREATE POLICY "Users can update their own team member preferences"
  ON public.team_members
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 3. Automatic in-app notification trigger for admins when an event is created
CREATE OR REPLACE FUNCTION public.notify_new_event_created()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.notifications (user_id, village_id, title, message, type, reference_id, action_url)
  SELECT DISTINCT
    recipients.user_id,
    NEW.village_id,
    '📅 New Event Created',
    coalesce(NEW.title, 'An event') || ' was scheduled for ' || to_char(NEW.event_date, 'DD Mon YYYY, HH12:MI AM') || coalesce(' at ' || NEW.location_tag, ''),
    'event'::public.notification_type,
    NEW.id,
    '/events'
  FROM (
    SELECT ur.user_id
    FROM public.user_roles ur
    WHERE ur.role = 'super_admin'::public.app_role
    
    UNION
    
    SELECT ur.user_id
    FROM public.user_roles ur
    JOIN public.profiles p ON p.user_id = ur.user_id AND p.status = 'active'
    WHERE ur.role = 'admin'::public.app_role
      AND (p.village_id = NEW.village_id OR NEW.village_id IS NULL)
  ) recipients
  WHERE recipients.user_id <> coalesce(NEW.created_by, '00000000-0000-0000-0000-000000000000'::uuid);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_new_event_created ON public.events;
CREATE TRIGGER notify_new_event_created
  AFTER INSERT ON public.events
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_new_event_created();

-- 4. Helper function to fetch admin recipient user IDs for push alerts
CREATE OR REPLACE FUNCTION public.get_event_admin_recipients(p_village_id uuid)
RETURNS TABLE (user_id uuid)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT DISTINCT ur.user_id
  FROM public.user_roles ur
  WHERE ur.role = 'super_admin'::public.app_role
  
  UNION
  
  SELECT DISTINCT ur.user_id
  FROM public.user_roles ur
  JOIN public.profiles p ON p.user_id = ur.user_id AND p.status = 'active'
  WHERE ur.role = 'admin'::public.app_role
    AND (p.village_id = p_village_id OR p_village_id IS NULL);
$$;

GRANT EXECUTE ON FUNCTION public.get_event_admin_recipients(uuid) TO authenticated;
