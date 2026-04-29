ALTER TABLE public.team_messages
  ALTER COLUMN content DROP NOT NULL;

ALTER TABLE public.team_messages
  ADD COLUMN IF NOT EXISTS media_url text,
  ADD COLUMN IF NOT EXISTS media_type text,
  ADD COLUMN IF NOT EXISTS file_name text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'team_messages_has_content'
      AND conrelid = 'public.team_messages'::regclass
  ) THEN
    ALTER TABLE public.team_messages
      ADD CONSTRAINT team_messages_has_content
      CHECK (
        NULLIF(trim(COALESCE(content, '')), '') IS NOT NULL
        OR media_url IS NOT NULL
      );
  END IF;
END $$;

ALTER TABLE public.team_messages
  DROP CONSTRAINT IF EXISTS team_messages_media_type_check;

ALTER TABLE public.team_messages
  ADD CONSTRAINT team_messages_media_type_check
  CHECK (
    media_type IS NULL OR media_type IN ('image', 'video', 'file')
  );
