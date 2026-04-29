CREATE OR REPLACE FUNCTION public.is_status_hidden_for_user(status_row_id uuid, lookup_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.village_status_hidden_users h
    WHERE h.status_id = status_row_id
      AND h.user_id = lookup_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_village_status(status_row_id uuid, actor_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.village_statuses s
    LEFT JOIN public.profiles p
      ON p.user_id = actor_user_id
    WHERE s.id = status_row_id
      AND (
        s.author_id = actor_user_id
        OR public.has_role(actor_user_id, 'super_admin'::public.app_role)
        OR (
          public.has_role(actor_user_id, 'admin'::public.app_role)
          AND COALESCE(p.role_change_locked, false) = true
        )
      )
  );
$$;

DROP POLICY IF EXISTS "Village members can view active statuses" ON public.village_statuses;
CREATE POLICY "Village members can view active statuses"
  ON public.village_statuses
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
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
        AND NOT public.is_status_hidden_for_user(village_statuses.id, auth.uid())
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
    OR public.can_manage_village_status(village_status_hidden_users.status_id, auth.uid())
  );

DROP POLICY IF EXISTS "Status owners and privileged admins can manage hidden users" ON public.village_status_hidden_users;
CREATE POLICY "Status owners and privileged admins can manage hidden users"
  ON public.village_status_hidden_users
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.can_manage_village_status(village_status_hidden_users.status_id, auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.village_statuses s
      JOIN public.profiles target_profile
        ON target_profile.user_id = village_status_hidden_users.user_id
      WHERE s.id = village_status_hidden_users.status_id
        AND target_profile.village_id = s.village_id
    )
  );

DROP POLICY IF EXISTS "Status owners and privileged admins can remove hidden users" ON public.village_status_hidden_users;
CREATE POLICY "Status owners and privileged admins can remove hidden users"
  ON public.village_status_hidden_users
  FOR DELETE
  TO authenticated
  USING (
    public.can_manage_village_status(village_status_hidden_users.status_id, auth.uid())
  );
