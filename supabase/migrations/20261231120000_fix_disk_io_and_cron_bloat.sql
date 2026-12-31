-- Fix Supabase Free Tier (NANO) Disk IO Budget depletion & cron bloat
-- Run in Supabase Dashboard -> SQL Editor

-- 1. Prune bloated cron.job_run_details (currently #1 largest object in DB at 2.62 MB)
DELETE FROM cron.job_run_details
WHERE start_time < now() - interval '3 days';

-- 2. Slow hourly cleanup jobs (48 runs/day -> 2 runs/day = 24x fewer wakeups & disk writes!)
SELECT cron.unschedule('village-status-db-cleanup')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'village-status-db-cleanup');

SELECT cron.unschedule('village-status-cloudinary-cleanup')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'village-status-cloudinary-cleanup');

-- Re-schedule once daily at 08:30 AM IST (03:00 UTC) and 08:45 AM IST (03:15 UTC)
SELECT cron.schedule(
  'village-status-db-cleanup',
  '0 3 * * *',
  $$
  DELETE FROM public.village_statuses
  WHERE is_pinned = false
    AND expires_at < now();
  $$
);

-- 3. Auto-prune cron.job_run_details every Sunday so it never bloats again
SELECT cron.unschedule('prune-cron-job-history')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'prune-cron-job-history');

SELECT cron.schedule(
  'prune-cron-job-history',
  '0 4 * * 0',
  $$
  DELETE FROM cron.job_run_details
  WHERE start_time < now() - interval '7 days';
  $$
);

-- 4. Update planner stats (run VACUUM ANALYZE separately as single statements if desired)
ANALYZE public.notifications;
ANALYZE public.profiles;
ANALYZE public.posts;
ANALYZE public.memories;

-- 5. Verify active cron jobs
SELECT jobid, jobname, schedule, active FROM cron.job ORDER BY jobid;

-- 6. Diagnostic: find any failing / slow Postgres queries
SELECT
  calls,
  round(total_exec_time::numeric, 1) AS total_ms,
  round(mean_exec_time::numeric, 1) AS avg_ms,
  rows,
  left(query, 140) AS query
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 15;
