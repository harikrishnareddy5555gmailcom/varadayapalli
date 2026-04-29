CREATE TABLE IF NOT EXISTS public.village_statuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  village_id UUID NOT NULL REFERENCES public.villages(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  content TEXT,
  media_url TEXT,
  media_type TEXT CHECK (media_type IN ('image', 'video')),
  background TEXT NOT NULL DEFAULT '#128c7e',
  author_is_secret BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT village_statuses_has_content CHECK (
    NULLIF(trim(COALESCE(content, '')), '') IS NOT NULL OR media_url IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS public.village_status_views (
  status_id UUID NOT NULL REFERENCES public.village_statuses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  viewed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (status_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.village_status_reactions (
  status_id UUID NOT NULL REFERENCES public.village_statuses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  reaction TEXT NOT NULL DEFAULT '❤️',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (status_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_village_statuses_village_active
  ON public.village_statuses(village_id, expires_at DESC, created_at DESC)
  WHERE is_hidden = false;

CREATE INDEX IF NOT EXISTS idx_village_status_views_status
  ON public.village_status_views(status_id, viewed_at DESC);

CREATE INDEX IF NOT EXISTS idx_village_status_reactions_status
  ON public.village_status_reactions(status_id, created_at DESC);

ALTER TABLE public.village_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.village_status_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.village_status_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Village members can view active statuses" ON public.village_statuses;
CREATE POLICY "Village members can view active statuses"
  ON public.village_statuses
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.village_id = village_statuses.village_id
    )
    AND (
      (is_hidden = false AND expires_at > now())
      OR author_id = auth.uid()
      OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );

DROP POLICY IF EXISTS "Admins can create statuses" ON public.village_statuses;
CREATE POLICY "Admins can create statuses"
  ON public.village_statuses
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND (
      public.has_role(auth.uid(), 'super_admin'::public.app_role)
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
    )
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.village_id = village_statuses.village_id
    )
  );

DROP POLICY IF EXISTS "Status owners and privileged admins can update" ON public.village_statuses;
CREATE POLICY "Status owners and privileged admins can update"
  ON public.village_statuses
  FOR UPDATE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND COALESCE(p.role_change_locked, false) = true
      )
    )
  )
  WITH CHECK (
    author_id = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND COALESCE(p.role_change_locked, false) = true
      )
    )
  );

DROP POLICY IF EXISTS "Status owners and privileged admins can delete" ON public.village_statuses;
CREATE POLICY "Status owners and privileged admins can delete"
  ON public.village_statuses
  FOR DELETE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR (
      public.has_role(auth.uid(), 'admin'::public.app_role)
      AND EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND COALESCE(p.role_change_locked, false) = true
      )
    )
  );

DROP POLICY IF EXISTS "Village members can add own status view" ON public.village_status_views;
CREATE POLICY "Village members can add own status view"
  ON public.village_status_views
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.village_statuses s
      JOIN public.profiles p ON p.user_id = auth.uid()
      WHERE s.id = village_status_views.status_id
        AND p.village_id = s.village_id
        AND s.expires_at > now()
    )
  );

DROP POLICY IF EXISTS "Status authors can see views" ON public.village_status_views;
CREATE POLICY "Status authors can see views"
  ON public.village_status_views
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.village_statuses s
      WHERE s.id = village_status_views.status_id
        AND (
          s.author_id = auth.uid()
          OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
        )
    )
  );

DROP POLICY IF EXISTS "Village members can react to statuses" ON public.village_status_reactions;
CREATE POLICY "Village members can react to statuses"
  ON public.village_status_reactions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.village_statuses s
      JOIN public.profiles p ON p.user_id = auth.uid()
      WHERE s.id = village_status_reactions.status_id
        AND p.village_id = s.village_id
        AND s.expires_at > now()
        AND s.is_hidden = false
    )
  );

DROP POLICY IF EXISTS "Users can update own status reactions" ON public.village_status_reactions;
CREATE POLICY "Users can update own status reactions"
  ON public.village_status_reactions
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can delete own status reactions" ON public.village_status_reactions;
CREATE POLICY "Users can delete own status reactions"
  ON public.village_status_reactions
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Village members can read status reactions" ON public.village_status_reactions;
CREATE POLICY "Village members can read status reactions"
  ON public.village_status_reactions
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.village_statuses s
      JOIN public.profiles p ON p.user_id = auth.uid()
      WHERE s.id = village_status_reactions.status_id
        AND p.village_id = s.village_id
    )
  );
