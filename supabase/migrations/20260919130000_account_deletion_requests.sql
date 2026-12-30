-- ─────────────────────────────────────────────────────────────────────────────
-- Migration: 20260919130000_account_deletion_requests.sql
-- Purpose: Account Deletion Request System for Super Admin Review
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'approved', 'rejected', 'completed', 'cancelled')),
  reason text,
  details jsonb DEFAULT '{}'::jsonb,
  requested_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;

-- Indexes for performance & single-active-request integrity
CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_user_id ON public.account_deletion_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_status ON public.account_deletion_requests(status);
CREATE INDEX IF NOT EXISTS idx_account_deletion_requests_requested_at ON public.account_deletion_requests(requested_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS account_deletion_requests_pending_unique
  ON public.account_deletion_requests(user_id)
  WHERE status IN ('pending', 'under_review');

-- Trigger for updated_at
CREATE OR REPLACE FUNCTION public.touch_account_deletion_requests_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS touch_account_deletion_requests_updated_at ON public.account_deletion_requests;
CREATE TRIGGER touch_account_deletion_requests_updated_at
  BEFORE UPDATE ON public.account_deletion_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_account_deletion_requests_updated_at();

-- RLS Policies

-- 1. SELECT: Normal users can view their own requests; Super Admins can view all requests
DROP POLICY IF EXISTS "Users can view own deletion requests" ON public.account_deletion_requests;
CREATE POLICY "Users can view own deletion requests"
  ON public.account_deletion_requests FOR SELECT
  USING (
    auth.uid() = user_id
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- 2. INSERT: Users can only submit a deletion request for themselves with 'pending' status
DROP POLICY IF EXISTS "Users can create own deletion request" ON public.account_deletion_requests;
CREATE POLICY "Users can create own deletion request"
  ON public.account_deletion_requests FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND status = 'pending'
  );

-- 3. UPDATE: Users can cancel their own pending request; Super Admins can update review/approval fields
DROP POLICY IF EXISTS "Users can cancel own pending request" ON public.account_deletion_requests;
CREATE POLICY "Users can cancel own pending request"
  ON public.account_deletion_requests FOR UPDATE
  USING (
    (auth.uid() = user_id AND status = 'pending')
    OR public.has_role(auth.uid(), 'super_admin')
  )
  WITH CHECK (
    (auth.uid() = user_id AND status = 'cancelled')
    OR public.has_role(auth.uid(), 'super_admin')
  );

-- 4. DELETE: Disallow permanent row deletion directly from client to maintain audit trail
DROP POLICY IF EXISTS "Disallow client deletion of requests" ON public.account_deletion_requests;
CREATE POLICY "Disallow client deletion of requests"
  ON public.account_deletion_requests FOR DELETE
  USING (false);

-- RPC: Safely submit a deletion request
CREATE OR REPLACE FUNCTION public.request_account_deletion(p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_existing_id uuid;
  v_request_id uuid;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Check if a pending or under-review request already exists
  SELECT id INTO v_existing_id
  FROM public.account_deletion_requests
  WHERE user_id = v_user_id
    AND status IN ('pending', 'under_review')
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'requestId', v_existing_id,
      'status', 'already_pending',
      'message', 'A deletion request is already pending review by a Super Admin.'
    );
  END IF;

  INSERT INTO public.account_deletion_requests (user_id, reason, status)
  VALUES (v_user_id, p_reason, 'pending')
  RETURNING id INTO v_request_id;

  RETURN jsonb_build_object(
    'success', true,
    'requestId', v_request_id,
    'status', 'submitted',
    'message', 'Deletion request submitted successfully. A Super Admin will review it.'
  );
END;
$$;

-- RPC: Cancel a pending deletion request
CREATE OR REPLACE FUNCTION public.cancel_account_deletion(p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_updated integer;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.account_deletion_requests
  SET status = 'cancelled', updated_at = now()
  WHERE id = p_request_id
    AND user_id = v_user_id
    AND status = 'pending';

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated = 0 THEN
    RETURN jsonb_build_object('success', false, 'message', 'Pending request not found or cannot be cancelled.');
  END IF;

  RETURN jsonb_build_object('success', true, 'message', 'Deletion request cancelled successfully.');
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_account_deletion(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_account_deletion(uuid) TO authenticated;
