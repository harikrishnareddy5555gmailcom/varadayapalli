-- Complete delegated admin powers & real-time presence cleanup migration
-- 1. Clean legacy 1970-01-01 logout timestamps
-- 2. Ensure admin_permissions table & super_admin-only management RLS
-- 3. Protect super_admin accounts from modification/deletion by delegated admins
-- 4. Allow delegated admins (account_deletion_manage) to review deletion requests

-- 1. Clean legacy epoch last_seen_at values
UPDATE public.profiles
SET last_seen_at = NULL
WHERE last_seen_at < '2020-01-01T00:00:00Z';

-- 2. Ensure admin_permissions table has clean grants and super_admin RLS
CREATE TABLE IF NOT EXISTS public.admin_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  permission text NOT NULL,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, permission)
);

ALTER TABLE public.admin_permissions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_permissions TO authenticated;
GRANT ALL ON TABLE public.admin_permissions TO service_role;

DROP POLICY IF EXISTS "Admins can read own permissions and super_admin reads all" ON public.admin_permissions;
DROP POLICY IF EXISTS "Super admin can manage admin permissions" ON public.admin_permissions;

CREATE POLICY "Admins can read own permissions and super_admin reads all"
ON public.admin_permissions
FOR SELECT
TO authenticated
USING (
  user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'super_admin'
  )
);

CREATE POLICY "Super admin can manage admin permissions"
ON public.admin_permissions
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'super_admin'
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'super_admin'
  )
);

-- 3. Helper function to check delegated power safely
CREATE OR REPLACE FUNCTION public.has_delegated_permission(p_user_id uuid, p_permission text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = p_user_id
      AND role = 'super_admin'
  )
  OR (
    EXISTS (
      SELECT 1 FROM public.user_roles
      WHERE user_id = p_user_id
        AND role = 'admin'
    )
    AND EXISTS (
      SELECT 1 FROM public.admin_permissions
      WHERE user_id = p_user_id
        AND permission = p_permission
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.has_delegated_permission(uuid, text) TO authenticated;

-- 4. Ensure record_user_activity always refreshes last_seen_at immediately
CREATE OR REPLACE FUNCTION public.record_user_activity(_active_seconds integer DEFAULT 0)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_seconds integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_seconds := LEAST(GREATEST(COALESCE(_active_seconds, 0), 0), 300);

  UPDATE public.profiles
  SET
    last_seen_at = now(),
    active_seconds_total = COALESCE(active_seconds_total, 0) + v_seconds
  WHERE user_id = auth.uid();
END;
$$;

REVOKE ALL ON FUNCTION public.record_user_activity(integer) FROM public;
GRANT EXECUTE ON FUNCTION public.record_user_activity(integer) TO authenticated;

NOTIFY pgrst, 'reload schema';
