-- Add Village AI feature flag on public.villages (disabled by default until Super Admin enables it)
ALTER TABLE public.villages
  ADD COLUMN IF NOT EXISTS ai_assistant_enabled boolean NOT NULL DEFAULT false;

NOTIFY pgrst, 'reload schema';
