CREATE TABLE IF NOT EXISTS public.village_status_hidden_users (
  status_id UUID NOT NULL REFERENCES public.village_statuses(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  hidden_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (status_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_village_status_hidden_users_user
  ON public.village_status_hidden_users(user_id, status_id);

ALTER TABLE public.village_status_hidden_users ENABLE ROW LEVEL SECURITY;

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
      author_id = auth.uid()
      OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
      OR public.has_role(auth.uid(), 'admin'::public.app_role)
      OR (
        is_hidden = false
        AND expires_at > now()
        AND NOT EXISTS (
          SELECT 1
          FROM public.village_status_hidden_users h
          WHERE h.status_id = village_statuses.id
            AND h.user_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS "Status owners and privileged admins can read hidden users" ON public.village_status_hidden_users;
CREATE POLICY "Status owners and privileged admins can read hidden users"
  ON public.village_status_hidden_users
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.village_statuses s
      WHERE s.id = village_status_hidden_users.status_id
        AND (
          s.author_id = auth.uid()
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
    )
  );

DROP POLICY IF EXISTS "Status owners and privileged admins can manage hidden users" ON public.village_status_hidden_users;
CREATE POLICY "Status owners and privileged admins can manage hidden users"
  ON public.village_status_hidden_users
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.village_statuses s
      WHERE s.id = village_status_hidden_users.status_id
        AND EXISTS (
          SELECT 1 FROM public.profiles target_profile
          WHERE target_profile.user_id = village_status_hidden_users.user_id
            AND target_profile.village_id = s.village_id
        )
        AND (
          s.author_id = auth.uid()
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
    )
  );

DROP POLICY IF EXISTS "Status owners and privileged admins can remove hidden users" ON public.village_status_hidden_users;
CREATE POLICY "Status owners and privileged admins can remove hidden users"
  ON public.village_status_hidden_users
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.village_statuses s
      WHERE s.id = village_status_hidden_users.status_id
        AND (
          s.author_id = auth.uid()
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
    )
  );
