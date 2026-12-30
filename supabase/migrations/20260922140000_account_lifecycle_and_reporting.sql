-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: 20260922140000_account_lifecycle_and_reporting.sql
-- Purpose:
--   1. Extend account_deletion_requests with 30-day scheduling & cancellation
--   2. Implement admin_permissions framework (account_deletion_manage)
--   3. Community content survival & author anonymization function
--   4. Content reporting system (content_reports table & RLS)
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. EXTEND account_deletion_requests TABLE
ALTER TABLE public.account_deletion_requests
  ADD COLUMN IF NOT EXISTS scheduled_for timestamptz DEFAULT (now() + interval '30 days'),
  ADD COLUMN IF NOT EXISTS deletion_type text DEFAULT 'scheduled' CHECK (deletion_type IN ('scheduled', 'immediate')),
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancellation_reason text;

CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_scheduled_for
  ON public.account_deletion_requests (scheduled_for)
  WHERE status IN ('pending', 'under_review');

-- 2. ADMIN PERMISSIONS FRAMEWORK
-- Defensively handle existing admin_permissions table if created previously without the 'permission' column
DO $$
DECLARE
  v_count integer := 0;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_name = 'admin_permissions'
  ) THEN
    -- Check if it lacks the 'permission' column
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns 
      WHERE table_schema = 'public' AND table_name = 'admin_permissions' AND column_name = 'permission'
    ) THEN
      -- Inspect if table has any rows
      EXECUTE 'SELECT count(*) FROM public.admin_permissions' INTO v_count;
      IF v_count = 0 THEN
        -- Empty or malformed table: recreate cleanly with proper schema
        DROP TABLE public.admin_permissions CASCADE;
        CREATE TABLE public.admin_permissions (
          id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
          permission text NOT NULL,
          granted_by uuid REFERENCES auth.users(id),
          granted_at timestamptz NOT NULL DEFAULT now(),
          CONSTRAINT admin_permissions_user_permission_unique UNIQUE (user_id, permission)
        );
      ELSE
        -- Table has existing records: safely add missing permission column
        ALTER TABLE public.admin_permissions ADD COLUMN permission text NOT NULL DEFAULT 'account_deletion_manage';
      END IF;
    END IF;
  ELSE
    -- Table does not exist: create cleanly
    CREATE TABLE public.admin_permissions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      permission text NOT NULL,
      granted_by uuid REFERENCES auth.users(id),
      granted_at timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT admin_permissions_user_permission_unique UNIQUE (user_id, permission)
    );
  END IF;
END $$;

-- Guarantee all required columns exist on admin_permissions
DO $$
BEGIN
  ALTER TABLE public.admin_permissions ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
  ALTER TABLE public.admin_permissions ADD COLUMN IF NOT EXISTS permission text NOT NULL DEFAULT 'account_deletion_manage';
  ALTER TABLE public.admin_permissions ADD COLUMN IF NOT EXISTS granted_by uuid REFERENCES auth.users(id);
  ALTER TABLE public.admin_permissions ADD COLUMN IF NOT EXISTS granted_at timestamptz NOT NULL DEFAULT now();
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Guarantee unique constraint exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint 
    WHERE conname = 'admin_permissions_user_permission_unique'
      AND conrelid = 'public.admin_permissions'::regclass
  ) THEN
    ALTER TABLE public.admin_permissions 
      ADD CONSTRAINT admin_permissions_user_permission_unique UNIQUE (user_id, permission);
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

ALTER TABLE public.admin_permissions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_admin_permissions_user_id ON public.admin_permissions(user_id);
CREATE INDEX IF NOT EXISTS idx_admin_permissions_permission ON public.admin_permissions(permission);

-- Helper function: check if user is super_admin OR has specific admin permission
CREATE OR REPLACE FUNCTION public.has_permission(p_user_id uuid, p_permission text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN false;
  END IF;

  -- Super Admin always has all permissions
  IF EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = p_user_id AND role = 'super_admin'
  ) THEN
    RETURN true;
  END IF;

  -- Check explicit permission grant for admin
  RETURN EXISTS (
    SELECT 1 FROM public.admin_permissions
    WHERE user_id = p_user_id AND permission = p_permission
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.has_permission(uuid, text) TO authenticated, anon;

-- RLS for admin_permissions:
-- Super Admins can view and manage all permissions
-- Admins can view their own permissions
DROP POLICY IF EXISTS "Super admins can manage admin permissions" ON public.admin_permissions;
CREATE POLICY "Super admins can manage admin permissions"
  ON public.admin_permissions FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Admins can view own permissions" ON public.admin_permissions;
CREATE POLICY "Admins can view own permissions"
  ON public.admin_permissions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- 3. COMMUNITY CONTENT PRESERVATION & ANONYMIZATION
-- Ensure author columns on community tables can be nullable so they survive deletion
DO $$
BEGIN
  ALTER TABLE public.posts ALTER COLUMN author_id DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.comments ALTER COLUMN author_id DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.memories ALTER COLUMN author_id DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.discussions ALTER COLUMN author_id DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.discussion_replies ALTER COLUMN author_id DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.events ALTER COLUMN created_by DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.polls ALTER COLUMN created_by DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.complaints ALTER COLUMN reporter_id DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.businesses ALTER COLUMN owner_id DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.projects ALTER COLUMN created_by DROP NOT NULL;
EXCEPTION WHEN others THEN NULL;
END $$;

-- Procedure to safely decouple and anonymize community content BEFORE auth user deletion
CREATE OR REPLACE FUNCTION public.anonymize_user_community_content(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_posts_count integer := 0;
  v_comments_count integer := 0;
  v_memories_count integer := 0;
  v_discussions_count integer := 0;
  v_events_count integer := 0;
  v_complaints_count integer := 0;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User ID required');
  END IF;

  -- 1. Decouple posts (content and photos survive; author becomes anonymous)
  UPDATE public.posts
  SET author_id = NULL
  WHERE author_id = p_user_id;
  GET DIAGNOSTICS v_posts_count = ROW_COUNT;

  -- 2. Decouple comments
  UPDATE public.comments
  SET author_id = NULL
  WHERE author_id = p_user_id;
  GET DIAGNOSTICS v_comments_count = ROW_COUNT;

  -- 3. Decouple memories
  UPDATE public.memories
  SET author_id = NULL
  WHERE author_id = p_user_id;
  GET DIAGNOSTICS v_memories_count = ROW_COUNT;

  -- 4. Decouple discussions & replies
  UPDATE public.discussions
  SET author_id = NULL
  WHERE author_id = p_user_id;
  GET DIAGNOSTICS v_discussions_count = ROW_COUNT;

  UPDATE public.discussion_replies
  SET author_id = NULL
  WHERE author_id = p_user_id;

  -- 5. Decouple events & polls
  UPDATE public.events
  SET created_by = NULL
  WHERE created_by = p_user_id;
  GET DIAGNOSTICS v_events_count = ROW_COUNT;

  UPDATE public.polls
  SET created_by = NULL
  WHERE created_by = p_user_id;

  -- 6. Decouple complaints
  UPDATE public.complaints
  SET reporter_id = NULL
  WHERE reporter_id = p_user_id;
  GET DIAGNOSTICS v_complaints_count = ROW_COUNT;

  -- 7. Anonymize donation records if any (keeps ledger totals intact without user link)
  UPDATE public.donations
  SET user_id = NULL, donor_name = 'Village Member'
  WHERE user_id = p_user_id;

  -- 8. Decouple village businesses (business remains listed in directory with owner_name, unlinked from deleted login)
  UPDATE public.businesses
  SET owner_id = NULL
  WHERE owner_id = p_user_id;

  -- 9. Decouple village development projects
  UPDATE public.projects
  SET created_by = NULL
  WHERE created_by = p_user_id;

  RETURN jsonb_build_object(
    'success', true,
    'posts_anonymized', v_posts_count,
    'comments_anonymized', v_comments_count,
    'memories_anonymized', v_memories_count,
    'discussions_anonymized', v_discussions_count,
    'events_anonymized', v_events_count,
    'complaints_anonymized', v_complaints_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.anonymize_user_community_content(uuid) TO authenticated, service_role;

-- 4. CONTENT REPORTING SYSTEM
CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  village_id uuid REFERENCES public.villages(id) ON DELETE CASCADE,
  content_type text NOT NULL CHECK (content_type IN ('post', 'comment', 'memory', 'discussion', 'discussion_reply', 'status', 'business', 'event', 'other')),
  content_id text NOT NULL,
  reported_user_id uuid,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'resolved', 'dismissed')),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  resolution text,
  resolution_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Guarantee all required columns exist on content_reports if pre-existing
DO $$
BEGIN
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS reporter_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS village_id uuid REFERENCES public.villages(id) ON DELETE CASCADE;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS content_type text;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS content_id text;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS reported_user_id uuid;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS reason text;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS details text;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending';
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES auth.users(id);
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS resolution text;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS resolution_notes text;
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
  ALTER TABLE public.content_reports ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Enable RLS
ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_content_reports_content ON public.content_reports(content_type, content_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_reporter ON public.content_reports(reporter_user_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_village ON public.content_reports(village_id);
CREATE INDEX IF NOT EXISTS idx_content_reports_status ON public.content_reports(status);
CREATE INDEX IF NOT EXISTS idx_content_reports_created_at ON public.content_reports(created_at DESC);

-- Prevent duplicate active reports from same reporter for same content
CREATE UNIQUE INDEX IF NOT EXISTS idx_content_reports_unique_active
  ON public.content_reports (reporter_user_id, content_type, content_id)
  WHERE status IN ('pending', 'under_review');

-- Touch updated_at trigger
CREATE OR REPLACE FUNCTION public.touch_content_reports_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS touch_content_reports_updated_at ON public.content_reports;
CREATE TRIGGER touch_content_reports_updated_at
  BEFORE UPDATE ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION public.touch_content_reports_updated_at();

-- RLS Policies for content_reports:
DROP POLICY IF EXISTS "Users can view own reports and admins can view all" ON public.content_reports;
CREATE POLICY "Users can view own reports and admins can view all"
  ON public.content_reports FOR SELECT
  TO authenticated
  USING (
    reporter_user_id = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'moderator')
  );

DROP POLICY IF EXISTS "Users can create reports" ON public.content_reports;
CREATE POLICY "Users can create reports"
  ON public.content_reports FOR INSERT
  TO authenticated
  WITH CHECK (
    reporter_user_id = auth.uid()
    AND status = 'pending'
  );

DROP POLICY IF EXISTS "Admins can update reports" ON public.content_reports;
CREATE POLICY "Admins can update reports"
  ON public.content_reports FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'moderator')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'moderator')
  );

DROP POLICY IF EXISTS "Disallow client deletion of reports" ON public.content_reports;
CREATE POLICY "Disallow client deletion of reports"
  ON public.content_reports FOR DELETE
  TO authenticated
  USING (false);

-- 5. UPDATE REQUEST_ACCOUNT_DELETION RPC TO COMPUTE 30-DAY SCHEDULED_FOR
CREATE OR REPLACE FUNCTION public.request_account_deletion(p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_existing_id uuid;
  v_existing_status text;
  v_existing_scheduled timestamptz;
  v_request_id uuid;
  v_scheduled_for timestamptz;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Check existing active request
  SELECT id, status, scheduled_for
  INTO v_existing_id, v_existing_status, v_existing_scheduled
  FROM public.account_deletion_requests
  WHERE user_id = v_user_id
    AND status IN ('pending', 'under_review')
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'requestId', v_existing_id,
      'status', 'already_pending',
      'scheduledFor', v_existing_scheduled,
      'message', 'A deletion request is already scheduled for this account.'
    );
  END IF;

  v_scheduled_for := now() + interval '30 days';

  INSERT INTO public.account_deletion_requests (
    user_id,
    reason,
    status,
    deletion_type,
    scheduled_for
  )
  VALUES (
    v_user_id,
    p_reason,
    'pending',
    'scheduled',
    v_scheduled_for
  )
  RETURNING id INTO v_request_id;

  RETURN jsonb_build_object(
    'success', true,
    'requestId', v_request_id,
    'status', 'scheduled',
    'scheduledFor', v_scheduled_for,
    'message', 'Account deletion scheduled. Permanent deletion will occur after 30 days.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_account_deletion(text) TO authenticated;

-- 6. AUTOMATIC 30-DAY DELETION SCHEDULER INTEGRATION
-- The Edge Function 'account-delete' is the SOLE authoritative executor of permanent account deletion.
-- Permanent deletions MUST execute the complete end-to-end flow:
--   1. Validate caller authorization (Super Admin, authorized Admin, or service cron)
--   2. Validate financial restrictions (responsible_admin on expenses, added_by on donations)
--   3. Anonymize community/shared content (posts, comments, memories, discussions, events, polls, etc.)
--   4. Delete personal Cloudinary avatar
--   5. Delete push notification tokens
--   6. Delete Supabase Auth user via auth.admin.deleteUser()
--   7. ONLY AFTER successful Auth deletion, mark status = 'completed'
--   8. Record audit log entry in admin_audit_log
--
-- Requests CANNOT become 'completed' unless the full permanent deletion process succeeds.

-- Drop any obsolete database-only completion function so requests can never be falsely marked completed
DROP FUNCTION IF EXISTS public.execute_due_account_deletions_fallback();

-- Optional pg_cron registration to invoke the authoritative account-delete Edge Function via pg_net
-- (Safe: skips gracefully if pg_cron or pg_net is not enabled in this environment)
DO $cron_reg$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') 
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    -- Unschedule legacy job name if present
    BEGIN
      PERFORM cron.unschedule('execute-due-account-deletions-daily');
    EXCEPTION WHEN OTHERS THEN NULL;
    END;

    -- Register daily Edge Function invocation at 02:00 AM UTC
    PERFORM cron.schedule(
      'execute-due-account-deletions-daily',
      '0 2 * * *',
      $$
      SELECT net.http_post(
        url := coalesce(current_setting('app.supabase_url', true), 'https://vwuwhqchylhghkcjkyou.supabase.co') || '/functions/v1/account-delete',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-cron-secret', coalesce(current_setting('app.cron_secret', true), current_setting('app.service_role_key', true), '')
        ),
        body := jsonb_build_object('action', 'execute_scheduled_deletions')
      );
      $$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron scheduler registration skipped: %', SQLERRM;
END $cron_reg$;
