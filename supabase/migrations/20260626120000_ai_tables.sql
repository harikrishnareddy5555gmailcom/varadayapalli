-- =============================================
-- AI ASSISTANT DATABASE SETUP
-- =============================================

BEGIN;

-- 1. Create Village AI Knowledge Table
CREATE TABLE IF NOT EXISTS public.village_ai_knowledge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  village_id uuid NOT NULL REFERENCES public.villages(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('timings', 'contacts', 'rules', 'general_info')),
  key_phrase text NOT NULL,
  content_en text NOT NULL,
  content_te text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Index for speedy searching
CREATE INDEX IF NOT EXISTS village_ai_knowledge_village_idx ON public.village_ai_knowledge(village_id);
CREATE INDEX IF NOT EXISTS village_ai_knowledge_key_phrase_idx ON public.village_ai_knowledge(key_phrase);

-- Enable RLS
ALTER TABLE public.village_ai_knowledge ENABLE ROW LEVEL SECURITY;

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.village_ai_knowledge TO authenticated;

-- Policies
CREATE POLICY "Authenticated users can view village AI knowledge"
  ON public.village_ai_knowledge
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.village_id = village_ai_knowledge.village_id
    )
    OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
  );

CREATE POLICY "Admins can manage village AI knowledge"
  ON public.village_ai_knowledge
  FOR ALL
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'moderator'::public.app_role)
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    OR public.has_role(auth.uid(), 'admin'::public.app_role)
    OR public.has_role(auth.uid(), 'moderator'::public.app_role)
  );

-- Trigger for updated_at column
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'update_village_ai_knowledge_updated_at') THEN
    CREATE TRIGGER update_village_ai_knowledge_updated_at
      BEFORE UPDATE ON public.village_ai_knowledge
      FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
  END IF;
END $$;


-- 2. Create AI Chat History Table
CREATE TABLE IF NOT EXISTS public.ai_chat_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'model')),
  content text NOT NULL,
  action_data jsonb DEFAULT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Index for fetching history per user
CREATE INDEX IF NOT EXISTS ai_chat_history_user_idx ON public.ai_chat_history(user_id, created_at DESC);

-- Enable RLS
ALTER TABLE public.ai_chat_history ENABLE ROW LEVEL SECURITY;

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_chat_history TO authenticated;

-- Policies
CREATE POLICY "Users can manage their own AI chat history"
  ON public.ai_chat_history
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Add tables to realtime publication if they aren't already
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'ai_chat_history'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.ai_chat_history;
  END IF;
END $$;

COMMIT;
