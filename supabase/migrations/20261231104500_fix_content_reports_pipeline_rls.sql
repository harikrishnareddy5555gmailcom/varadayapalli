-- Full fix for content_reports pipeline (fixes 403 Forbidden on GET/POST/UPDATE)
-- Ensures table exists, grants explicit privileges, uses self-contained RLS policies
-- without fragile helper-function dependencies, and reloads PostgREST schema cache.

CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  village_id uuid REFERENCES public.villages(id) ON DELETE CASCADE,
  content_type text NOT NULL,
  content_id text NOT NULL,
  reported_user_id uuid,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'pending',
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  resolution text,
  resolution_notes text,
  
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

-- Explicit table grants (missing grants cause 403 Forbidden even when RLS allows access)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.content_reports TO authenticated;
GRANT ALL ON TABLE public.content_reports TO service_role;

-- Drop old policies cleanly
DROP POLICY IF EXISTS "Users can view own reports and admins can view all" ON public.content_reports;
DROP POLICY IF EXISTS "Users can create reports" ON public.content_reports;
DROP POLICY IF EXISTS "Admins can update reports" ON public.content_reports;
DROP POLICY IF EXISTS "Disallow client deletion of reports" ON public.content_reports;
DROP POLICY IF EXISTS "Super admins can delete reports" ON public.content_reports;

-- 1. SELECT: Reporter sees own reports; super_admin / admin / moderator see all
CREATE POLICY "Users can view own reports and admins can view all"
ON public.content_reports
FOR SELECT
TO authenticated
USING (
  reporter_user_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('super_admin', 'admin', 'moderator')
  )
);

-- 2. INSERT: Any authenticated user can submit a pending report as themselves
CREATE POLICY "Users can create reports"
ON public.content_reports
FOR INSERT
TO authenticated
WITH CHECK (
  reporter_user_id = auth.uid()
  AND status = 'pending'
);

-- 3. UPDATE: super_admin / admin / moderator can review, resolve, or dismiss reports
CREATE POLICY "Admins can update reports"
ON public.content_reports
FOR UPDATE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('super_admin', 'admin', 'moderator')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role IN ('super_admin', 'admin', 'moderator')
  )
);

-- 4. DELETE: super_admin only
CREATE POLICY "Super admins can delete reports"
ON public.content_reports
FOR DELETE
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid()
      AND role = 'super_admin'
  )
);

-- Ensure indexes exist for fast moderation queries
CREATE INDEX IF NOT EXISTS idx_content_reports_content ON public.content_reports(content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_reporter ON public.content_reports(reporter_user_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_village ON public.content_reports(village_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_status ON public.content_reports(status);
CREATE INDEX IF NOT EXISTS idx_content_reports_created_at ON public.content_reports(created_at DESC);

NOTIFY pgrst, 'reload schema';
