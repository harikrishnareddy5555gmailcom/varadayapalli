ALTER TABLE public.memories
  ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS deleted_by uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.table_constraints
    WHERE constraint_name = 'memories_deleted_by_fkey'
      AND table_schema = 'public'
      AND table_name = 'memories'
  ) THEN
    ALTER TABLE public.memories
      ADD CONSTRAINT memories_deleted_by_fkey
      FOREIGN KEY (deleted_by) REFERENCES public.profiles(user_id) ON DELETE SET NULL;
  END IF;
END $$;

UPDATE public.memories
SET
  updated_at = COALESCE(updated_at, created_at, now()),
  is_hidden = COALESCE(is_hidden, false),
  is_featured = COALESCE(is_featured, false)
WHERE updated_at IS NULL
   OR is_hidden IS NULL
   OR is_featured IS NULL;

DROP POLICY IF EXISTS "Authenticated users can view memories" ON public.memories;
CREATE POLICY "Authenticated users can view active memories"
  ON public.memories FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND (
      deleted_at IS NULL
      OR has_role(auth.uid(), 'super_admin'::app_role)
    )
  );

DROP POLICY IF EXISTS "Authors and admins can delete memories" ON public.memories;
DROP POLICY IF EXISTS "Only super admins can permanently delete memories" ON public.memories;
CREATE POLICY "Only super admins can permanently delete memories"
  ON public.memories FOR DELETE
  USING (has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "Authors and admins can update memories" ON public.memories;
CREATE POLICY "Authors and admins can update memories"
  ON public.memories FOR UPDATE
  USING (
    auth.uid() = author_id
    OR has_role(auth.uid(), 'super_admin'::app_role)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'moderator'::app_role)
  )
  WITH CHECK (
    auth.uid() = author_id
    OR has_role(auth.uid(), 'super_admin'::app_role)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'moderator'::app_role)
  );

DROP TRIGGER IF EXISTS update_memories_updated_at ON public.memories;
CREATE TRIGGER update_memories_updated_at
  BEFORE UPDATE ON public.memories
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.soft_delete_memory(p_memory_id uuid)
RETURNS public.memories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_memory public.memories;
BEGIN
  SELECT *
  INTO v_memory
  FROM public.memories
  WHERE id = p_memory_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Memory not found';
  END IF;

  IF NOT (
    auth.uid() = v_memory.author_id
    OR has_role(auth.uid(), 'super_admin'::app_role)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'moderator'::app_role)
  ) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;

  UPDATE public.memories
  SET
    deleted_at = now(),
    deleted_by = auth.uid(),
    is_hidden = true,
    is_featured = false
  WHERE id = p_memory_id
  RETURNING * INTO v_memory;

  RETURN v_memory;
END;
$$;

CREATE OR REPLACE FUNCTION public.restore_memory(p_memory_id uuid)
RETURNS public.memories
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_memory public.memories;
BEGIN
  IF NOT has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'Only super admins can restore memories';
  END IF;

  UPDATE public.memories
  SET
    deleted_at = NULL,
    deleted_by = NULL,
    is_hidden = false
  WHERE id = p_memory_id
  RETURNING * INTO v_memory;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Memory not found';
  END IF;

  RETURN v_memory;
END;
$$;

GRANT EXECUTE ON FUNCTION public.soft_delete_memory(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_memory(uuid) TO authenticated;
