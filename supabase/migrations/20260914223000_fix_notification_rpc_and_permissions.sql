-- ═══════════════════════════════════════════════════════════════════════════
-- Migration: Fix Notification RPC Ambiguity & Table Permissions
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. Alter notifications.type to TEXT to eliminate enum mismatch errors
ALTER TABLE public.notifications ALTER COLUMN type DROP DEFAULT;
ALTER TABLE public.notifications ALTER COLUMN type TYPE TEXT USING type::TEXT;
ALTER TABLE public.notifications ALTER COLUMN type SET DEFAULT 'general';

-- 2. Drop conflicting overloaded versions of create_village_notifications
DROP FUNCTION IF EXISTS public.create_village_notifications(UUID, TEXT, TEXT, public.notification_type, TEXT, UUID, UUID);
DROP FUNCTION IF EXISTS public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID);
DROP FUNCTION IF EXISTS public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, UUID, UUID);

-- 3. Create the canonical create_village_notifications function with standard TEXT types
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
AS 
BEGIN
    INSERT INTO public.notifications (user_id, village_id, title, message, type, action_url, reference_id)
    SELECT p.id, p_village_id, p_title, p_message, p_type, p_action_url, p_reference_id
    FROM public.profiles p
    WHERE p.village_id = p_village_id
      AND (p_exclude_user_id IS NULL OR (p.id <> p_exclude_user_id AND p.user_id <> p_exclude_user_id));
END;
;

GRANT EXECUTE ON FUNCTION public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) TO authenticated, service_role, anon;

-- 3. Fix "permission denied for table registration_notification_recipients"
GRANT ALL ON TABLE public.registration_notification_recipients TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.registration_notification_recipients TO authenticated;
