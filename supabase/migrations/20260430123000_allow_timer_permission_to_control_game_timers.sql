-- Let users with only the Timer permission control game_timers.

grant select, insert, update, delete on public.game_timers to authenticated;

drop policy if exists "Admins and game managers can manage timers" on public.game_timers;
drop policy if exists "Admins can manage timers" on public.game_timers;

create policy "Admins and timer staff can manage timers"
  on public.game_timers
  for all
  to authenticated
  using (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    or public.has_role(auth.uid(), 'admin'::public.app_role)
    or exists (
      select 1
      from public.game_permissions gp
      where gp.game_id = game_timers.game_id
        and gp.user_id = auth.uid()
        and (
          gp.can_manage_game = true
          or gp.can_control_timer = true
        )
    )
  )
  with check (
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    or public.has_role(auth.uid(), 'admin'::public.app_role)
    or exists (
      select 1
      from public.game_permissions gp
      where gp.game_id = game_timers.game_id
        and gp.user_id = auth.uid()
        and (
          gp.can_manage_game = true
          or gp.can_control_timer = true
        )
    )
  );
