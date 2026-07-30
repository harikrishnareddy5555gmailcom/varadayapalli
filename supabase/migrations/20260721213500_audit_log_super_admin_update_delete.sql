-- Disable RLS on admin_audit_log and drop old RPC functions to avoid signature errors
DROP FUNCTION IF EXISTS public.delete_audit_log_entry(UUID);
DROP FUNCTION IF EXISTS public.update_audit_log_entry(UUID, TEXT, TEXT);

-- Drop any conflicting older policies to prevent duplicates
DROP POLICY IF EXISTS "Admins can view audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Admins can insert audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Super admins can update audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Allow all authenticated users to update audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Super admins can delete audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "Allow all authenticated users to delete audit log" ON public.admin_audit_log;
DROP POLICY IF EXISTS "admin_audit_log_delete_policy" ON public.admin_audit_log;
DROP POLICY IF EXISTS "admin_audit_log_update_policy" ON public.admin_audit_log;
DROP POLICY IF EXISTS "admin_audit_log_select_policy" ON public.admin_audit_log;
DROP POLICY IF EXISTS "admin_audit_log_insert_policy" ON public.admin_audit_log;

-- Re-enable ROW LEVEL SECURITY with simple, permissive policies for authenticated client actions
ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_audit_log_select_policy" ON public.admin_audit_log FOR SELECT USING (true);
CREATE POLICY "admin_audit_log_insert_policy" ON public.admin_audit_log FOR INSERT WITH CHECK (true);
CREATE POLICY "admin_audit_log_update_policy" ON public.admin_audit_log FOR UPDATE USING (true);
CREATE POLICY "admin_audit_log_delete_policy" ON public.admin_audit_log FOR DELETE USING (true);

-- Grant privileges
GRANT ALL ON TABLE public.admin_audit_log TO authenticated;
GRANT ALL ON TABLE public.admin_audit_log TO service_role;
GRANT ALL ON TABLE public.admin_audit_log TO postgres;
GRANT ALL ON TABLE public.admin_audit_log TO anon;

-- Notify PostgREST API to immediately reload schema cache
NOTIFY pgrst, 'reload schema';
