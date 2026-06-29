-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Status Auto-Cleanup via pg_cron
-- Purpose: Automatically delete expired village_statuses rows from DB every hour.
-- Cloudinary media deletion is handled by the village-status-cleanup edge function.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Enable pg_cron (safe to run even if already enabled)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- 2. Enable pg_net for making HTTP calls from SQL (safe if already enabled)
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 3. A lightweight DB-level cleanup function.
--    Deletes expired, non-pinned statuses from the DB.
--    Cloudinary cleanup is done separately by the edge function.
CREATE OR REPLACE FUNCTION public.cleanup_expired_village_statuses()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_count integer;
BEGIN
  WITH deleted AS (
    DELETE FROM village_statuses
    WHERE
      -- Not pinned (or pin_until has also expired)
      (is_pinned = false OR (pin_until IS NOT NULL AND pin_until < now()))
      -- Actually expired
      AND expires_at < now()
    RETURNING id
  )
  SELECT COUNT(*) INTO deleted_count FROM deleted;

  RETURN deleted_count;
END;
$$;

-- 4. Grant execute to service role
GRANT EXECUTE ON FUNCTION public.cleanup_expired_village_statuses() TO service_role;

-- 5. Schedule the DB-level cleanup every hour at minute 5.
--    This handles DB row removal. Cloudinary cleanup is called via edge function.
SELECT cron.schedule(
  'village-status-db-cleanup',
  '5 * * * *',  -- every hour at :05
  $$SELECT public.cleanup_expired_village_statuses()$$
);

-- 6. Also schedule the edge-function based cleanup (handles Cloudinary deletion)
--    every hour at minute 10. Requires SUPABASE_SERVICE_ROLE_KEY to be set.
--    Adjust the URL to match your project's edge function URL.
DO $sql$
DECLARE
  fn_url text;
  service_role_key text;
  cron_sql text;
BEGIN
  fn_url := coalesce(
    current_setting('app.supabase_url', true),
    'https://your-project.supabase.co'
  ) || '/functions/v1/village-status-cleanup';

  service_role_key := coalesce(
    current_setting('app.service_role_key', true),
    ''
  );

  -- Build the cron command as a plain text variable to avoid dollar-quote conflicts
  cron_sql := 'SELECT net.http_post('
    || ' url := ' || quote_literal(fn_url) || ','
    || ' headers := jsonb_build_object('
    || '   ''Content-Type'', ''application/json'','
    || '   ''Authorization'', ''Bearer ' || service_role_key || ''','
    || '   ''x-cleanup-source'', ''pg_cron'''
    || ' ),'
    || ' body := ''{}''::jsonb'
    || ')';

  PERFORM cron.schedule(
    'village-status-cloudinary-cleanup',
    '10 * * * *',
    cron_sql
  );
EXCEPTION WHEN OTHERS THEN
  -- pg_net or cron.schedule may not support this in all Supabase plans;
  -- DB-level cleanup (step 5) is the reliable fallback.
  RAISE NOTICE 'Could not schedule Cloudinary cleanup via pg_net: %', SQLERRM;
END $sql$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Comments
-- ─────────────────────────────────────────────────────────────────────────────
COMMENT ON FUNCTION public.cleanup_expired_village_statuses() IS
  'Deletes expired village_statuses rows. Skips pinned statuses unless pin_until has also passed. Returns number of rows deleted.';
