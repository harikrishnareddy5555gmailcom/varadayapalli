GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.village_statuses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.village_status_views TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.village_status_reactions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.village_status_hidden_users TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_status_hidden_for_user(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_village_status(uuid, uuid) TO authenticated;
