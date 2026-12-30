-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: 20260922200000_fix_account_deletion_rls_and_notifications.sql
-- Purpose:
--   1. Fix HTTP 403 (Postgres 42501) on account_deletion_requests table
--      by granting table privileges to authenticated role and updating
--      SELECT and UPDATE policies to use public.has_permission().
--   2. Fix HTTP 409 (Postgres 23503 foreign key violation) on
--      create_village_notifications by inserting profiles.user_id instead of profiles.id.
-- ─────────────────────────────────────────────────────────────────────────────

-- ═════════════════════════════════════════════════════════════════════════════
-- PART 1: account_deletion_requests Table Privileges & RLS Policies
-- ═════════════════════════════════════════════════════════════════════════════

-- 1. Grant table-level permissions to authenticated users
GRANT SELECT, INSERT, UPDATE
ON TABLE public.account_deletion_requests
TO authenticated;

-- 2. Replace SELECT policy:
--    Allows owner to view own request, and admins with account_deletion_manage
--    (including Super Admins) to view all requests in the queue.
DROP POLICY IF EXISTS "Users can view own deletion requests" ON public.account_deletion_requests;
CREATE POLICY "Users can view own deletion requests"
  ON public.account_deletion_requests FOR SELECT
  TO authenticated
  USING (
    auth.uid() = user_id
    OR public.has_permission(auth.uid(), 'account_deletion_manage')
  );

-- 3. Replace UPDATE policy:
--    Allows owner to cancel their own pending request, and admins with account_deletion_manage
--    (including Super Admins) to perform administrative review/status updates.
DROP POLICY IF EXISTS "Users can cancel own pending request" ON public.account_deletion_requests;
CREATE POLICY "Users can cancel own pending request"
  ON public.account_deletion_requests FOR UPDATE
  TO authenticated
  USING (
    (auth.uid() = user_id AND status = 'pending')
    OR public.has_permission(auth.uid(), 'account_deletion_manage')
  )
  WITH CHECK (
    (auth.uid() = user_id AND status = 'cancelled')
    OR public.has_permission(auth.uid(), 'account_deletion_manage')
  );

-- NOTE: "Users can create own deletion request" (INSERT) and
-- "Disallow client deletion of requests" (DELETE USING (false))
-- are strictly preserved and untouched.


-- ═════════════════════════════════════════════════════════════════════════════
-- PART 2: create_village_notifications Foreign Key Bug Fix
-- ═════════════════════════════════════════════════════════════════════════════

-- Replace RPC with exact same signature and logic, but correctly inserting
-- profiles.user_id (which references auth.users(id)) instead of profiles.id.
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
DECLARE
    v_ref_id UUID := NULL;
BEGIN
    IF p_reference_id IS NOT NULL AND p_reference_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        v_ref_id := p_reference_id::uuid;
    END IF;

    INSERT INTO public.notifications (user_id, village_id, title, message, type, action_url, reference_id)
    SELECT p.user_id, p_village_id, p_title, p_message, p_type, p_action_url, v_ref_id
    FROM public.profiles p
    WHERE p.village_id = p_village_id
      AND p.user_id IS NOT NULL
      AND (p_exclude_user_id IS NULL OR (p.id <> p_exclude_user_id AND p.user_id <> p_exclude_user_id));
END;
$$;

REVOKE EXECUTE
ON FUNCTION public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID)
FROM anon, public;

GRANT EXECUTE
ON FUNCTION public.create_village_notifications(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID)
TO authenticated, service_role;
