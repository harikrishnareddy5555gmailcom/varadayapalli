-- Migration: village status improvements
-- Date: 2026-06-23

-- 1. Create friendships table (for Friends Only privacy setting)
CREATE TABLE IF NOT EXISTS public.friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id1 UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  user_id2 UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('requested', 'accepted', 'blocked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT friendships_unique_pair UNIQUE (user_id1, user_id2),
  CONSTRAINT friendships_ordered_users CHECK (user_id1 < user_id2)
);

-- 2. Add announcement & pinning columns to village_statuses
ALTER TABLE public.village_statuses
  ADD COLUMN IF NOT EXISTS is_announcement BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_emergency BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS priority_level INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pin_priority INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_until TIMESTAMPTZ DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS highlight_color TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS admin_verified BOOLEAN NOT NULL DEFAULT false;

-- 3. Create status_segments table
CREATE TABLE IF NOT EXISTS public.village_status_segments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status_id UUID NOT NULL REFERENCES public.village_statuses(id) ON DELETE CASCADE,
  segment_index INT NOT NULL,
  media_url TEXT NOT NULL,
  duration DECIMAL(6,2) NOT NULL,
  thumbnail_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Update status_views to support detailed tracking
ALTER TABLE public.village_status_views
  ADD COLUMN IF NOT EXISTS watched_duration DECIMAL(6,2) DEFAULT 0.0,
  ADD COLUMN IF NOT EXISTS completed BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS rewatch_count INT DEFAULT 0;

-- 5. Create status_replies table
CREATE TABLE IF NOT EXISTS public.village_status_replies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status_id UUID NOT NULL REFERENCES public.village_statuses(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  message TEXT,
  media_url TEXT,
  media_type TEXT CHECK (media_type IN ('image', 'audio', 'video')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Create status_mentions table
CREATE TABLE IF NOT EXISTS public.village_status_mentions (
  status_id UUID NOT NULL REFERENCES public.village_statuses(id) ON DELETE CASCADE,
  mentioned_user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (status_id, mentioned_user_id)
);

-- 7. Create status_privacy settings table
CREATE TABLE IF NOT EXISTS public.village_status_privacy (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE UNIQUE,
  privacy_type TEXT NOT NULL CHECK (privacy_type IN ('everyone', 'village_only', 'friends_only', 'custom_exclude', 'admin_only', 'family_only')),
  excluded_user_ids UUID[] DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Create status_analytics table
CREATE TABLE IF NOT EXISTS public.village_status_analytics (
  status_id UUID PRIMARY KEY REFERENCES public.village_statuses(id) ON DELETE CASCADE,
  total_views INT DEFAULT 0,
  unique_views INT DEFAULT 0,
  completion_rate DECIMAL(5,2) DEFAULT 0.0,
  total_watch_duration DECIMAL(10,2) DEFAULT 0.0,
  drop_off_points JSONB DEFAULT '{}',
  reaction_counts JSONB DEFAULT '{}',
  reply_counts INT DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Setup RLS Policies
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.village_status_segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.village_status_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.village_status_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.village_status_privacy ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.village_status_analytics ENABLE ROW LEVEL SECURITY;

-- 10. Security Definer Helper for Visibility Checks
CREATE OR REPLACE FUNCTION public.can_user_view_status(_status_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
DECLARE
  v_author_id UUID;
  v_village_id UUID;
  v_privacy_type TEXT;
  v_is_hidden BOOLEAN;
  v_expires_at TIMESTAMPTZ;
  v_is_pinned BOOLEAN;
  v_pin_until TIMESTAMPTZ;
  v_user_village_id UUID;
BEGIN
  -- Fetch status details
  SELECT author_id, village_id, is_hidden, expires_at, is_pinned, pin_until
  INTO v_author_id, v_village_id, v_is_hidden, v_expires_at, v_is_pinned, v_pin_until
  FROM public.village_statuses
  WHERE id = _status_id;

  -- Fetch user village
  SELECT village_id INTO v_user_village_id FROM public.profiles WHERE user_id = _user_id;

  -- If status does not exist or user is from a different village, deny
  IF v_author_id IS NULL OR v_user_village_id != v_village_id THEN
    RETURN FALSE;
  END IF;

  -- Author, Super Admin, and Admin can always view
  IF v_author_id = _user_id OR public.has_role(_user_id, 'super_admin') OR public.has_role(_user_id, 'admin') THEN
    RETURN TRUE;
  END IF;

  -- If hidden, deny
  IF v_is_hidden THEN
    RETURN FALSE;
  END IF;

  -- Check expiration for non-pinned
  IF NOT v_is_pinned AND v_expires_at <= now() THEN
    RETURN FALSE;
  END IF;

  -- Check pin expiration
  IF v_is_pinned AND v_pin_until IS NOT NULL AND v_pin_until <= now() THEN
    RETURN FALSE;
  END IF;

  -- Check custom exclude list
  IF EXISTS (
    SELECT 1 FROM public.village_status_hidden_users
    WHERE status_id = _status_id AND user_id = _user_id
  ) THEN
    RETURN FALSE;
  END IF;

  -- Fetch status privacy type
  SELECT privacy_type INTO v_privacy_type
  FROM public.village_status_privacy
  WHERE user_id = v_author_id;

  -- Handle default privacy
  IF v_privacy_type IS NULL OR v_privacy_type = 'everyone' OR v_privacy_type = 'village_only' THEN
    RETURN TRUE;
  END IF;

  -- Handle admin_only privacy
  IF v_privacy_type = 'admin_only' THEN
    RETURN public.has_role(_user_id, 'admin') OR public.has_role(_user_id, 'super_admin');
  END IF;

  -- Handle friends_only privacy
  IF v_privacy_type = 'friends_only' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.friendships
      WHERE ((user_id1 = v_author_id AND user_id2 = _user_id) OR (user_id1 = _user_id AND user_id2 = v_author_id))
        AND status = 'accepted'
    );
  END IF;

  RETURN TRUE;
END;
$$;

-- 11. RLS Rules
DROP POLICY IF EXISTS "Users can view their own friendships" ON public.friendships;
CREATE POLICY "Users can view their own friendships" ON public.friendships
  FOR SELECT TO authenticated USING (auth.uid() = user_id1 OR auth.uid() = user_id2);

DROP POLICY IF EXISTS "Users can create their own friendships" ON public.friendships;
CREATE POLICY "Users can create their own friendships" ON public.friendships
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id1 OR auth.uid() = user_id2);

DROP POLICY IF EXISTS "Users can update/delete their own friendships" ON public.friendships;
CREATE POLICY "Users can update/delete their own friendships" ON public.friendships
  FOR ALL TO authenticated USING (auth.uid() = user_id1 OR auth.uid() = user_id2);

DROP POLICY IF EXISTS "Village members can select segments for active statuses" ON public.village_status_segments;
CREATE POLICY "Village members can select segments for active statuses" ON public.village_status_segments
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.village_statuses s
      WHERE s.id = village_status_segments.status_id
    )
  );

DROP POLICY IF EXISTS "Status authors can manage segments" ON public.village_status_segments;
CREATE POLICY "Status authors can manage segments" ON public.village_status_segments
  FOR ALL TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.village_statuses s
      WHERE s.id = village_status_segments.status_id AND s.author_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can view their own privacy setting" ON public.village_status_privacy;
CREATE POLICY "Users can view their own privacy setting" ON public.village_status_privacy
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage their own privacy setting" ON public.village_status_privacy;
CREATE POLICY "Users can manage their own privacy setting" ON public.village_status_privacy
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Village members can view status mentions" ON public.village_status_mentions;
CREATE POLICY "Village members can view status mentions" ON public.village_status_mentions
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Status authors can create mentions" ON public.village_status_mentions;
CREATE POLICY "Status authors can create mentions" ON public.village_status_mentions
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.village_statuses s
      WHERE s.id = village_status_mentions.status_id AND s.author_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Status authors and reply senders can view replies" ON public.village_status_replies;
CREATE POLICY "Status authors and reply senders can view replies" ON public.village_status_replies
  FOR SELECT TO authenticated USING (
    auth.uid() = sender_id OR
    EXISTS (
      SELECT 1 FROM public.village_statuses s
      WHERE s.id = village_status_replies.status_id AND s.author_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Village members can send replies" ON public.village_status_replies;
CREATE POLICY "Village members can send replies" ON public.village_status_replies
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = sender_id);

DROP POLICY IF EXISTS "Status authors and admins can see analytics" ON public.village_status_analytics;
CREATE POLICY "Status authors and admins can see analytics" ON public.village_status_analytics
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.village_statuses s
      WHERE s.id = village_status_analytics.status_id
        AND (s.author_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'admin'))
    )
  );

DROP POLICY IF EXISTS "Village members can view active statuses" ON public.village_statuses;
CREATE POLICY "Village members can view active statuses"
  ON public.village_statuses
  FOR SELECT
  TO authenticated
  USING (public.can_user_view_status(id, auth.uid()));
