-- Idempotent script to add missing core tables to the Supabase Realtime publication
DO $$
DECLARE
    t_name text;
    tables_to_add text[] := ARRAY[
        'polls',
        'poll_votes',
        'posts',
        'comments',
        'likes',
        'notifications',
        'complaints',
        'events',
        'event_programs',
        'discussions',
        'discussion_replies',
        'projects',
        'project_updates',
        'businesses',
        'profiles',
        'memories',
        'donations',
        'expenses',
        'donation_campaigns',
        'village_statuses',
        'village_status_views',
        'village_status_reactions',
        'village_status_hidden_users'
    ];
BEGIN
    -- Ensure publication exists
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        CREATE PUBLICATION supabase_realtime;
    END IF;

    FOREACH t_name IN ARRAY tables_to_add LOOP
        -- Check if table exists in public schema
        IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = t_name) THEN
            -- Check if table is already in the publication
            IF NOT EXISTS (
                SELECT 1 
                FROM pg_publication_tables 
                WHERE pubname = 'supabase_realtime' 
                  AND schemaname = 'public' 
                  AND tablename = t_name
            ) THEN
                EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t_name);
            END IF;
        END IF;
    END LOOP;
END $$;
