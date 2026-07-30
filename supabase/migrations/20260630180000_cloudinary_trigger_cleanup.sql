-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: Cloudinary Trigger Cleanup Webhook
-- Purpose: Automatically trigger Cloudinary media deletion via Edge Function
--          on any DELETE or UPDATE operations for tables containing media.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Ensure required extensions exist
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Create the helper function to request Cloudinary cleanup asynchronously
CREATE OR REPLACE FUNCTION public.request_cloudinary_cleanup(urls text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  service_role_key text;
  supabase_url text;
  payload jsonb;
  request_id bigint;
BEGIN
  IF urls IS NULL OR array_length(urls, 1) IS NULL OR array_length(urls, 1) = 0 THEN
    RETURN;
  END IF;

  service_role_key := coalesce(
    current_setting('app.settings.service_role_key', true),
    current_setting('app.service_role_key', true),
    ''
  );
  supabase_url := coalesce(
    current_setting('app.settings.supabase_url', true),
    current_setting('app.supabase_url', true),
    'https://your-project.supabase.co'
  );

  payload := jsonb_build_object('urls', urls);

  -- Perform the asynchronous HTTP POST request using pg_net
  SELECT net.http_post(
    url := supabase_url || '/functions/v1/cloudinary-cleanup-webhook',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || service_role_key
    ),
    body := payload
  ) INTO request_id;

EXCEPTION WHEN OTHERS THEN
  -- Safely ignore HTTP queue failures to prevent blocking critical DB transactions
  RAISE NOTICE 'Could not queue Cloudinary cleanup request: %', SQLERRM;
END;
$$;

-- 3. Create the database trigger function
CREATE OR REPLACE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_urls text[] := array[]::text[];
  elem text;
BEGIN
  -- ── Check table and extract URLs ──────────────────────────────────────────
  IF TG_TABLE_NAME = 'village_statuses' THEN
    IF (TG_OP = 'DELETE' AND old.media_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.media_url IS NOT NULL AND (new.media_url IS NULL OR new.media_url <> old.media_url)) THEN
      deleted_urls := array_append(deleted_urls, old.media_url);
    END IF;

  ELSIF TG_TABLE_NAME = 'team_media' THEN
    IF (TG_OP = 'DELETE' AND old.media_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.media_url IS NOT NULL AND (new.media_url IS NULL OR new.media_url <> old.media_url)) THEN
      deleted_urls := array_append(deleted_urls, old.media_url);
    END IF;

  ELSIF TG_TABLE_NAME = 'team_messages' THEN
    IF (TG_OP = 'DELETE' AND old.media_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.media_url IS NOT NULL AND (new.media_url IS NULL OR new.media_url <> old.media_url)) THEN
      deleted_urls := array_append(deleted_urls, old.media_url);
    END IF;

  ELSIF TG_TABLE_NAME = 'village_documents' THEN
    IF (TG_OP = 'DELETE' AND old.file_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.file_url IS NOT NULL AND (new.file_url IS NULL OR new.file_url <> old.file_url)) THEN
      IF old.storage_provider = 'cloudinary' THEN
        deleted_urls := array_append(deleted_urls, old.file_url);
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'donations' THEN
    IF (TG_OP = 'DELETE' AND old.proof_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.proof_url IS NOT NULL AND (new.proof_url IS NULL OR new.proof_url <> old.proof_url)) THEN
      deleted_urls := array_append(deleted_urls, old.proof_url);
    END IF;

  ELSIF TG_TABLE_NAME = 'expenses' THEN
    IF (TG_OP = 'DELETE' AND old.proof_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.proof_url IS NOT NULL AND (new.proof_url IS NULL OR new.proof_url <> old.proof_url)) THEN
      deleted_urls := array_append(deleted_urls, old.proof_url);
    END IF;

  ELSIF TG_TABLE_NAME = 'game_memories' THEN
    IF (TG_OP = 'DELETE' AND old.image_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.image_url IS NOT NULL AND (new.image_url IS NULL OR new.image_url <> old.image_url)) THEN
      deleted_urls := array_append(deleted_urls, old.image_url);
    END IF;

  ELSIF TG_TABLE_NAME = 'profiles' THEN
    IF (TG_OP = 'DELETE' AND old.avatar_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.avatar_url IS NOT NULL AND (new.avatar_url IS NULL OR new.avatar_url <> old.avatar_url)) THEN
      deleted_urls := array_append(deleted_urls, old.avatar_url);
    END IF;

  ELSIF TG_TABLE_NAME = 'villages' THEN
    IF TG_OP = 'DELETE' THEN
      IF old.logo_url IS NOT NULL THEN deleted_urls := array_append(deleted_urls, old.logo_url); END IF;
      IF old.banner_url IS NOT NULL THEN deleted_urls := array_append(deleted_urls, old.banner_url); END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF old.logo_url IS NOT NULL AND (new.logo_url IS NULL OR new.logo_url <> old.logo_url) THEN deleted_urls := array_append(deleted_urls, old.logo_url); END IF;
      IF old.banner_url IS NOT NULL AND (new.banner_url IS NULL OR new.banner_url <> old.banner_url) THEN deleted_urls := array_append(deleted_urls, old.banner_url); END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'teams' THEN
    IF (TG_OP = 'DELETE' AND old.cover_url IS NOT NULL) OR (TG_OP = 'UPDATE' AND old.cover_url IS NOT NULL AND (new.cover_url IS NULL OR new.cover_url <> old.cover_url)) THEN
      deleted_urls := array_append(deleted_urls, old.cover_url);
    END IF;

  ELSIF TG_TABLE_NAME = 'memories' THEN
    IF TG_OP = 'DELETE' AND old.image_urls IS NOT NULL THEN
      deleted_urls := old.image_urls;
    ELSIF TG_OP = 'UPDATE' AND old.image_urls IS NOT NULL THEN
      SELECT array_agg(elem) INTO deleted_urls
      FROM unnest(old.image_urls) elem
      WHERE elem IS NOT NULL
        AND (new.image_urls IS NULL OR NOT (new.image_urls @> array[elem]));
    END IF;

  ELSIF TG_TABLE_NAME = 'donation_campaigns' THEN
    IF TG_OP = 'DELETE' AND old.image_urls IS NOT NULL THEN
      deleted_urls := old.image_urls;
    ELSIF TG_OP = 'UPDATE' AND old.image_urls IS NOT NULL THEN
      SELECT array_agg(elem) INTO deleted_urls
      FROM unnest(old.image_urls) elem
      WHERE elem IS NOT NULL
        AND (new.image_urls IS NULL OR NOT (new.image_urls @> array[elem]));
    END IF;

  ELSIF TG_TABLE_NAME = 'businesses' THEN
    IF TG_OP = 'DELETE' AND old.image_urls IS NOT NULL THEN
      deleted_urls := old.image_urls;
    ELSIF TG_OP = 'UPDATE' AND old.image_urls IS NOT NULL THEN
      SELECT array_agg(elem) INTO deleted_urls
      FROM unnest(old.image_urls) elem
      WHERE elem IS NOT NULL
        AND (new.image_urls IS NULL OR NOT (new.image_urls @> array[elem]));
    END IF;

  ELSIF TG_TABLE_NAME = 'posts' THEN
    IF TG_OP = 'DELETE' AND old.media_urls IS NOT NULL THEN
      deleted_urls := old.media_urls;
    ELSIF TG_OP = 'UPDATE' AND old.media_urls IS NOT NULL THEN
      SELECT array_agg(elem) INTO deleted_urls
      FROM unnest(old.media_urls) elem
      WHERE elem IS NOT NULL
        AND (new.media_urls IS NULL OR NOT (new.media_urls @> array[elem]));
    END IF;
  END IF;

  -- ── Trigger Cleanup Asynchronously ─────────────────────────────────────────
  IF deleted_urls IS NOT NULL AND coalesce(array_length(deleted_urls, 1), 0) > 0 THEN
    PERFORM public.request_cloudinary_cleanup(deleted_urls);
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN old;
  ELSE
    RETURN new;
  END IF;
END;
$$;

-- 4. Attach trigger to each target table
DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.village_statuses;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.village_statuses
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.team_media;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.team_media
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.team_messages;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.team_messages
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.village_documents;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.village_documents
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.donations;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.donations
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.expenses;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.game_memories;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.game_memories
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.profiles;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.villages;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.villages
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.teams;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.memories;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.memories
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.donation_campaigns;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.donation_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.businesses;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

DROP TRIGGER IF EXISTS tr_cloudinary_cleanup ON public.posts;
CREATE TRIGGER tr_cloudinary_cleanup
  AFTER DELETE OR UPDATE ON public.posts
  FOR EACH ROW EXECUTE FUNCTION public.on_row_deleted_or_updated_cloudinary_cleanup();

-- 5. Un-schedule redundant status cleanup cron job
--    Since database row deletions will now trigger Cloudinary cleanups immediately,
--    the secondary edge-function cron is no longer needed.
DO $$
BEGIN
  PERFORM cron.unschedule('village-status-cloudinary-cleanup');
EXCEPTION WHEN OTHERS THEN
  -- Ignore if cron.unschedule is not supported or the schedule does not exist
  RAISE NOTICE 'Could not unschedule redundant cron job: %', SQLERRM;
END $$;
