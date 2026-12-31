-- Secure super_admin-only UPDATE and DELETE policies for public.admin_audit_log
-- Replaces overly permissive or missing policies that caused RLS to block super_admin deletions.

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_audit_log_update_policy" ON public.admin_audit_log;
DROP POLICY IF EXISTS "admin_audit_log_delete_policy" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Super admins can update audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Super admins can delete audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Allow all authenticated users to update audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Allow all authenticated users to delete audit log" ON public.admin_audit_log;

CREATE POLICY "Super admins can update audit log"
ON public.admin_audit_log
FOR UPDATE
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

CREATE POLICY "Super admins can delete audit log"
ON public.admin_audit_log
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'super_admin'
  )
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_audit_log TO authenticated;
