-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: register_device_push_token Security Definer RPC
-- Purpose: Safely register a device's push token, avoiding RLS upsert conflicts
--          when switching user accounts on the same mobile device.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.register_device_push_token(
  p_token text,
  p_user_id uuid,
  p_village_id uuid,
  p_platform text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER -- Runs with database owner privileges, bypassing RLS restrictions
AS $$
BEGIN
  -- 1. Remove any existing records for this token, regardless of who owns them.
  --    This prevents cross-account unique key conflicts on the same device.
  DELETE FROM public.user_push_tokens 
  WHERE token = p_token;

  -- 2. Insert the new token record for the current user.
  INSERT INTO public.user_push_tokens (user_id, village_id, token, platform, enabled, last_seen_at)
  VALUES (p_user_id, p_village_id, p_token, p_platform, true, now());
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.register_device_push_token TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_device_push_token TO anon;
