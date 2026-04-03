ALTER TABLE public.notifications
ADD COLUMN IF NOT EXISTS action_url TEXT;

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
  WHERE profiles.village_id = p_village_id
    AND profiles.status = 'active'
    AND (p_exclude_user_id IS NULL OR profiles.user_id <> p_exclude_user_id);

  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_village_notifications(UUID, TEXT, TEXT, public.notification_type, TEXT, UUID, UUID) TO authenticated;
