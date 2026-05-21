-- Harden teams, tasks, comments, activity logs, and team chat RLS.

create table if not exists public.team_task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.team_tasks(id) on delete cascade,
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  content text not null check (length(trim(content)) > 0 and length(content) <= 1000),
  created_at timestamptz not null default now()
);

create table if not exists public.team_activity_log (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  actor_id uuid references public.profiles(user_id) on delete set null,
  action text not null,
  target_label text,
  created_at timestamptz not null default now()
);

create index if not exists team_task_comments_task_id_created_at_idx
  on public.team_task_comments (task_id, created_at);

create index if not exists team_activity_log_team_id_created_at_idx
  on public.team_activity_log (team_id, created_at desc);

grant select, insert, update, delete on public.teams to authenticated;
grant select, insert, update, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.team_tasks to authenticated;
grant select, insert, delete on public.team_task_comments to authenticated;
grant select, insert on public.team_activity_log to authenticated;
grant select, insert, delete on public.team_messages to authenticated;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_tasks enable row level security;
alter table public.team_task_comments enable row level security;
alter table public.team_activity_log enable row level security;
alter table public.team_messages enable row level security;

create or replace function public.is_team_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.has_role(auth.uid(), 'super_admin'::public.app_role)
    or public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'moderator'::public.app_role);
$$;

create or replace function public.set_team_message_user_id()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.user_id := auth.uid();
  return new;
end;
$$;

drop trigger if exists set_team_message_user_id_before_insert on public.team_messages;
create trigger set_team_message_user_id_before_insert
before insert on public.team_messages
for each row
execute function public.set_team_message_user_id();

-- Teams
drop policy if exists "Authenticated users can view teams" on public.teams;
drop policy if exists "Admins can manage teams" on public.teams;

create policy "Authenticated users can view teams"
on public.teams
for select
to authenticated
using (auth.uid() is not null);

create policy "Admins can manage teams"
on public.teams
for all
to authenticated
using (public.is_team_admin())
with check (public.is_team_admin());

-- Team members
drop policy if exists "Authenticated users can view team members" on public.team_members;
drop policy if exists "Admins can manage team members" on public.team_members;

create policy "Authenticated users can view team members"
on public.team_members
for select
to authenticated
using (auth.uid() is not null);

create policy "Admins can manage team members"
on public.team_members
for all
to authenticated
using (public.is_team_admin())
with check (public.is_team_admin());

-- Team tasks
drop policy if exists "Authenticated users can view team tasks" on public.team_tasks;
drop policy if exists "Admins can manage team tasks" on public.team_tasks;
drop policy if exists "Task assignees can update their tasks" on public.team_tasks;

create policy "Authenticated users can view team tasks"
on public.team_tasks
for select
to authenticated
using (auth.uid() is not null);

create policy "Admins can manage team tasks"
on public.team_tasks
for all
to authenticated
using (public.is_team_admin())
with check (public.is_team_admin());

create policy "Task assignees can update their tasks"
on public.team_tasks
for update
to authenticated
using (auth.uid() = assigned_to)
with check (auth.uid() = assigned_to);

-- Task comments
drop policy if exists "Authenticated users can view task comments" on public.team_task_comments;
drop policy if exists "Users can add own task comments" on public.team_task_comments;
drop policy if exists "Authors and admins can delete task comments" on public.team_task_comments;

create policy "Authenticated users can view task comments"
on public.team_task_comments
for select
to authenticated
using (auth.uid() is not null);

create policy "Users can add own task comments"
on public.team_task_comments
for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Authors and admins can delete task comments"
on public.team_task_comments
for delete
to authenticated
using (auth.uid() = user_id or public.is_team_admin());

-- Team activity log: append-only from the client.
drop policy if exists "Authenticated users can view team activity" on public.team_activity_log;
drop policy if exists "Users can insert own team activity" on public.team_activity_log;

create policy "Authenticated users can view team activity"
on public.team_activity_log
for select
to authenticated
using (auth.uid() is not null);

create policy "Users can insert own team activity"
on public.team_activity_log
for insert
to authenticated
with check (auth.uid() = actor_id);

-- Team messages
drop policy if exists "Authenticated users can view team messages" on public.team_messages;
drop policy if exists "Authenticated users can send team messages" on public.team_messages;
drop policy if exists "Authors and admins can delete team messages" on public.team_messages;

create policy "Authenticated users can view team messages"
on public.team_messages
for select
to authenticated
using (auth.uid() is not null);

create policy "Authenticated users can send team messages"
on public.team_messages
for insert
to authenticated
with check (
  auth.uid() is not null
  and user_id = auth.uid()
  and exists (
    select 1
    from public.teams t
    where t.id = team_messages.team_id
  )
);

create policy "Authors and admins can delete team messages"
on public.team_messages
for delete
to authenticated
using (user_id = auth.uid() or public.is_team_admin());
