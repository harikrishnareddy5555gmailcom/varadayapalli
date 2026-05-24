-- Registration alerts and user activity visibility.

alter table public.profiles
  add column if not exists last_seen_at timestamptz,
  add column if not exists active_seconds_total integer not null default 0;

create index if not exists idx_profiles_last_seen_at
  on public.profiles (last_seen_at desc);

create table if not exists public.registration_notification_recipients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  village_id uuid references public.villages(id) on delete cascade,
  enabled boolean not null default true,
  selected_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, village_id)
);

alter table public.registration_notification_recipients enable row level security;

grant select, insert, update, delete
  on table public.registration_notification_recipients
  to authenticated;

create index if not exists idx_registration_notification_recipients_user_id
  on public.registration_notification_recipients (user_id);

create index if not exists idx_registration_notification_recipients_village_enabled
  on public.registration_notification_recipients (village_id, enabled);

drop policy if exists "Super admins can view registration alert recipients" on public.registration_notification_recipients;
create policy "Super admins can view registration alert recipients"
  on public.registration_notification_recipients
  for select
  to authenticated
  using (public.has_role(auth.uid(), 'super_admin'::public.app_role));

drop policy if exists "Super admins can manage registration alert recipients" on public.registration_notification_recipients;
create policy "Super admins can manage registration alert recipients"
  on public.registration_notification_recipients
  for all
  to authenticated
  using (public.has_role(auth.uid(), 'super_admin'::public.app_role))
  with check (public.has_role(auth.uid(), 'super_admin'::public.app_role));

create or replace function public.touch_registration_notification_recipients_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists touch_registration_notification_recipients_updated_at on public.registration_notification_recipients;
create trigger touch_registration_notification_recipients_updated_at
  before update on public.registration_notification_recipients
  for each row
  execute function public.touch_registration_notification_recipients_updated_at();

create or replace function public.record_user_activity(_active_seconds integer default 0)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_seconds integer;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  v_seconds := least(greatest(coalesce(_active_seconds, 0), 0), 300);

  update public.profiles
  set
    last_seen_at = now(),
    active_seconds_total = coalesce(active_seconds_total, 0) + v_seconds
  where user_id = auth.uid();
end;
$$;

revoke all on function public.record_user_activity(integer) from public;
grant execute on function public.record_user_activity(integer) to authenticated;

create or replace function public.notify_new_profile_registration()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notifications (user_id, village_id, title, message, type, reference_id, action_url)
  select distinct
    recipients.user_id,
    new.village_id,
    'New registration',
    coalesce(new.full_name, 'A new member') || ' is waiting for approval.',
    'general'::public.notification_type,
    new.id,
    '/admin/users'
  from (
    select ur.user_id
    from public.user_roles ur
    where ur.role = 'super_admin'::public.app_role

    union

    select rnr.user_id
    from public.registration_notification_recipients rnr
    join public.user_roles ur
      on ur.user_id = rnr.user_id
     and ur.role = 'admin'::public.app_role
    join public.profiles admin_profile
      on admin_profile.user_id = rnr.user_id
     and admin_profile.status = 'active'
    where rnr.enabled = true
      and (
        rnr.village_id = new.village_id
        or (rnr.village_id is null and new.village_id is null)
      )
  ) recipients
  where recipients.user_id <> new.user_id;

  return new;
end;
$$;

drop trigger if exists notify_new_profile_registration on public.profiles;
create trigger notify_new_profile_registration
  after insert on public.profiles
  for each row
  execute function public.notify_new_profile_registration();
