-- Migration: 20260923163000_fix_account_deletion_audit_and_poll_retention.sql
-- Description:
--   1. Preserve deletion-request audit history after Auth deletion (user_full_name snapshot, user_id SET NULL).
--   2. Allow Admin/Super Admin accounts to be deleted even if they previously reviewed requests (reviewed_by SET NULL).
--   3. Preserve historical poll vote tallies after user profile deletion (poll_votes.user_id SET NULL).
--   4. Extend anonymize_user_community_content to decouple poll_votes.
--   5. Update request_account_deletion RPC to snapshot user_full_name at request creation time.

-- ============================================================================
-- PART 1: account_deletion_requests Audit Preservation & Foreign Key Updates
-- ============================================================================

-- 1. Add user_full_name snapshot column
ALTER TABLE public.account_deletion_requests
  ADD COLUMN IF NOT EXISTS user_full_name TEXT NULL;

-- 2. Backfill existing requests with profile full_name
UPDATE public.account_deletion_requests r
SET user_full_name = COALESCE(p.full_name, 'Village Member')
FROM public.profiles p
WHERE r.user_id = p.user_id AND r.user_full_name IS NULL;

UPDATE public.account_deletion_requests
SET user_full_name = 'Village Member'
WHERE user_full_name IS NULL;

-- 3. Make user_id nullable so completed request survives auth deletion
ALTER TABLE public.account_deletion_requests
  ALTER COLUMN user_id DROP NOT NULL;

-- 4. Update foreign key constraints to ON DELETE SET NULL
ALTER TABLE public.account_deletion_requests
  DROP CONSTRAINT IF EXISTS account_deletion_requests_user_id_fkey,
  ADD CONSTRAINT account_deletion_requests_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.account_deletion_requests
  DROP CONSTRAINT IF EXISTS account_deletion_requests_reviewed_by_fkey,
  ADD CONSTRAINT account_deletion_requests_reviewed_by_fkey
    FOREIGN KEY (reviewed_by) REFERENCES auth.users(id) ON DELETE SET NULL;

-- ============================================================================
-- PART 2: poll_votes Historical Vote Count Preservation
-- ============================================================================

-- 1. Make user_id nullable so vote survives profile deletion
ALTER TABLE public.poll_votes
  ALTER COLUMN user_id DROP NOT NULL;

-- 2. Update foreign key constraint to ON DELETE SET NULL
ALTER TABLE public.poll_votes
  DROP CONSTRAINT IF EXISTS poll_votes_user_id_fkey,
  ADD CONSTRAINT poll_votes_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(user_id) ON DELETE SET NULL;

-- ============================================================================
-- PART 3: anonymize_user_community_content Extension
-- ============================================================================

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
  v_votes_count integer := 0;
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
  SET donor_id = NULL, donor_name = 'Village Member'
  WHERE donor_id = p_user_id;

  -- 8. Decouple village businesses (business remains listed in directory with owner_name, unlinked from deleted login)
  UPDATE public.businesses
  SET owner_id = NULL
  WHERE owner_id = p_user_id;

  -- 9. Decouple village development projects
  UPDATE public.projects
  SET created_by = NULL
  WHERE created_by = p_user_id;

  -- 10. Decouple poll votes so historical vote tallies do not decrement
  UPDATE public.poll_votes
  SET user_id = NULL
  WHERE user_id = p_user_id;
  GET DIAGNOSTICS v_votes_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'success', true,
    'posts_anonymized', v_posts_count,
    'comments_anonymized', v_comments_count,
    'memories_anonymized', v_memories_count,
    'discussions_anonymized', v_discussions_count,
    'events_anonymized', v_events_count,
    'complaints_anonymized', v_complaints_count,
    'votes_anonymized', v_votes_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.anonymize_user_community_content(uuid) TO authenticated, service_role;

-- ============================================================================
-- PART 4: request_account_deletion Name Snapshotting
-- ============================================================================

CREATE OR REPLACE FUNCTION public.request_account_deletion(p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_full_name text;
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

  -- Snapshot current profile full_name
  SELECT full_name INTO v_full_name
  FROM public.profiles
  WHERE user_id = v_user_id;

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
    user_full_name,
    reason,
    status,
    deletion_type,
    scheduled_for
  )
  VALUES (
    v_user_id,
    COALESCE(v_full_name, 'Village Member'),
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
