-- App lock release permissions, game creator permissions, and server-synced timers.

create or replace function public.get_server_time()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$
  select now();
$$;

grant execute on function public.get_server_time() to authenticated;

create or replace function public.is_game_creator(_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.games g
    where g.id = _game_id
      and g.created_by = auth.uid()
  );
$$;

create or replace function public.can_grant_game_permissions(_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    or public.is_game_creator(_game_id);
$$;

create or replace function public.can_manage_game(_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    or public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.is_game_creator(_game_id)
    or exists (
      select 1
      from public.game_permissions gp
      where gp.game_id = _game_id
        and gp.user_id = auth.uid()
        and gp.can_manage_game = true
    );
$$;

create or replace function public.can_manage_game_teams(_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.can_manage_game(_game_id)
    or exists (
      select 1
      from public.game_permissions gp
      where gp.game_id = _game_id
        and gp.user_id = auth.uid()
        and gp.can_manage_teams = true
    );
$$;

create or replace function public.can_update_game_scores(_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.can_manage_game(_game_id)
    or exists (
      select 1
      from public.game_permissions gp
      where gp.game_id = _game_id
        and gp.user_id = auth.uid()
        and gp.can_update_scores = true
    );
$$;

create or replace function public.can_add_game_commentary(_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.can_manage_game(_game_id)
    or exists (
      select 1
      from public.game_permissions gp
      where gp.game_id = _game_id
        and gp.user_id = auth.uid()
        and gp.can_add_commentary = true
    );
$$;

create or replace function public.can_control_game_timer(_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.can_manage_game(_game_id)
    or exists (
      select 1
      from public.game_permissions gp
      where gp.game_id = _game_id
        and gp.user_id = auth.uid()
        and gp.can_control_timer = true
    );
$$;

grant execute on function public.is_game_creator(uuid) to authenticated;
grant execute on function public.can_grant_game_permissions(uuid) to authenticated;
grant execute on function public.can_manage_game(uuid) to authenticated;
grant execute on function public.can_manage_game_teams(uuid) to authenticated;
grant execute on function public.can_update_game_scores(uuid) to authenticated;
grant execute on function public.can_add_game_commentary(uuid) to authenticated;
grant execute on function public.can_control_game_timer(uuid) to authenticated;

drop policy if exists "Admins and game managers can manage games" on public.games;
drop policy if exists "Admins creators and game managers can manage games" on public.games;
create policy "Admins creators and game managers can manage games"
  on public.games
  for all
  to authenticated
  using (public.can_manage_game(id))
  with check (public.can_manage_game(id));

drop policy if exists "Admins can manage game permissions" on public.game_permissions;
drop policy if exists "Super admins and creators can manage game permissions" on public.game_permissions;
create policy "Super admins and creators can manage game permissions"
  on public.game_permissions
  for all
  to authenticated
  using (public.can_grant_game_permissions(game_id))
  with check (public.can_grant_game_permissions(game_id));

drop policy if exists "Admins and team managers can manage game teams" on public.game_teams;
drop policy if exists "Authorized staff can manage game teams" on public.game_teams;
create policy "Authorized staff can manage game teams"
  on public.game_teams
  for all
  to authenticated
  using (public.can_manage_game_teams(game_id))
  with check (public.can_manage_game_teams(game_id));

drop policy if exists "Admins and team managers can manage game team members" on public.game_team_members;
drop policy if exists "Authorized staff can manage game team members" on public.game_team_members;
create policy "Authorized staff can manage game team members"
  on public.game_team_members
  for all
  to authenticated
  using (public.can_manage_game_teams(game_id))
  with check (public.can_manage_game_teams(game_id));

drop policy if exists "Admins and team managers can manage game substitutions" on public.game_substitutions;
drop policy if exists "Authorized staff can manage game substitutions" on public.game_substitutions;
create policy "Authorized staff can manage game substitutions"
  on public.game_substitutions
  for all
  to authenticated
  using (public.can_manage_game_teams(game_id))
  with check (public.can_manage_game_teams(game_id));

drop policy if exists "Admins and scorekeepers can manage scores" on public.scores;
drop policy if exists "Authorized staff can manage scores" on public.scores;
create policy "Authorized staff can manage scores"
  on public.scores
  for all
  to authenticated
  using (public.can_update_game_scores(game_id))
  with check (public.can_update_game_scores(game_id));

drop policy if exists "Admins and scorekeepers can manage cricket states" on public.game_cricket_states;
drop policy if exists "Authorized staff can manage cricket states" on public.game_cricket_states;
create policy "Authorized staff can manage cricket states"
  on public.game_cricket_states
  for all
  to authenticated
  using (public.can_update_game_scores(game_id))
  with check (public.can_update_game_scores(game_id));

drop policy if exists "Admins and scorekeepers can manage cricket player stats" on public.game_cricket_player_stats;
drop policy if exists "Authorized staff can manage cricket player stats" on public.game_cricket_player_stats;
create policy "Authorized staff can manage cricket player stats"
  on public.game_cricket_player_stats
  for all
  to authenticated
  using (public.can_update_game_scores(game_id))
  with check (public.can_update_game_scores(game_id));

drop policy if exists "Authorized users can add commentary" on public.game_commentary;
drop policy if exists "Authorized staff can manage commentary" on public.game_commentary;
create policy "Authorized staff can manage commentary"
  on public.game_commentary
  for all
  to authenticated
  using (public.can_add_game_commentary(game_id))
  with check (public.can_add_game_commentary(game_id));

drop policy if exists "Admins and timer staff can manage timers" on public.game_timers;
drop policy if exists "Admins and game managers can manage timers" on public.game_timers;
drop policy if exists "Admins can manage timers" on public.game_timers;
drop policy if exists "Authorized staff can manage timers" on public.game_timers;
create policy "Authorized staff can manage timers"
  on public.game_timers
  for all
  to authenticated
  using (public.can_control_game_timer(game_id))
  with check (public.can_control_game_timer(game_id));

create or replace function public.prevent_non_super_admin_app_release_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (
    new.app_download_url is distinct from old.app_download_url
    or new.app_version is distinct from old.app_version
    or new.app_release_notes is distinct from old.app_release_notes
    or new.app_released_at is distinct from old.app_released_at
  ) and not public.has_role(auth.uid(), 'super_admin'::public.app_role) then
    raise exception 'Only super admins can publish app releases';
  end if;

  return new;
end;
$$;

drop trigger if exists prevent_non_super_admin_app_release_changes on public.villages;
create trigger prevent_non_super_admin_app_release_changes
  before update on public.villages
  for each row
  execute function public.prevent_non_super_admin_app_release_changes();

drop policy if exists "Admins can upload app releases" on storage.objects;
drop policy if exists "Super admins can upload app releases" on storage.objects;
create policy "Super admins can upload app releases"
  on storage.objects
  for insert
  with check (
    bucket_id = 'app-releases'
    and public.has_role(auth.uid(), 'super_admin'::public.app_role)
  );

drop policy if exists "Admins can update app releases" on storage.objects;
drop policy if exists "Super admins can update app releases" on storage.objects;
create policy "Super admins can update app releases"
  on storage.objects
  for update
  using (
    bucket_id = 'app-releases'
    and public.has_role(auth.uid(), 'super_admin'::public.app_role)
  );

drop policy if exists "Admins can delete app releases" on storage.objects;
drop policy if exists "Super admins can delete app releases" on storage.objects;
create policy "Super admins can delete app releases"
  on storage.objects
  for delete
  using (
    bucket_id = 'app-releases'
    and public.has_role(auth.uid(), 'super_admin'::public.app_role)
  );
