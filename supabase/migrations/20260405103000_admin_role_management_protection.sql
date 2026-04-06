ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS role_change_locked boolean NOT NULL DEFAULT false;

WITH ranked_roles AS (
  SELECT
    id,
    user_id,
    row_number() OVER (
      PARTITION BY user_id
      ORDER BY
        CASE role
          WHEN 'super_admin' THEN 1
          WHEN 'admin' THEN 2
          WHEN 'moderator' THEN 3
          ELSE 4
        END,
        created_at DESC
    ) AS row_num
  FROM public.user_roles
)
DELETE FROM public.user_roles ur
USING ranked_roles rr
WHERE ur.id = rr.id
  AND rr.row_num > 1;

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_user_id_unique
ON public.user_roles (user_id);

DROP POLICY IF EXISTS "Only super admins can assign roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins can manage all roles" ON public.user_roles;
DROP POLICY IF EXISTS "Super admins see all user roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins see roles excluding super_admin" ON public.user_roles;
DROP POLICY IF EXISTS "Users see own role" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can manage non protected roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can insert non protected roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can update non protected roles" ON public.user_roles;
DROP POLICY IF EXISTS "Admins can delete non protected roles" ON public.user_roles;

CREATE POLICY "Super admins see all user roles"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role));

CREATE POLICY "Admins see roles excluding super_admin"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (
    (public.has_role(auth.uid(), 'admin'::public.app_role) OR public.has_role(auth.uid(), 'moderator'::public.app_role))
    AND role != 'super_admin'::public.app_role
  );

CREATE POLICY "Users see own role"
  ON public.user_roles
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() AND role != 'super_admin'::public.app_role);

CREATE POLICY "Super admins can manage all roles"
  ON public.user_roles
  FOR ALL
  TO authenticated
  USING (public.has_role(auth.uid(), 'super_admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'super_admin'::public.app_role));

CREATE POLICY "Admins can insert non protected roles"
  ON public.user_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    AND role != 'super_admin'::public.app_role
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = user_roles.user_id
        AND COALESCE(p.role_change_locked, false) = false
    )
  );

CREATE POLICY "Admins can update non protected roles"
  ON public.user_roles
  FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    AND role != 'super_admin'::public.app_role
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = user_roles.user_id
        AND COALESCE(p.role_change_locked, false) = false
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    AND role != 'super_admin'::public.app_role
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = user_roles.user_id
        AND COALESCE(p.role_change_locked, false) = false
    )
  );

CREATE POLICY "Admins can delete non protected roles"
  ON public.user_roles
  FOR DELETE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    AND role != 'super_admin'::public.app_role
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = user_roles.user_id
        AND COALESCE(p.role_change_locked, false) = false
    )
  );
