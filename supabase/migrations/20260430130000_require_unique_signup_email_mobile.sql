-- Require signup email for password reset and keep signup identifiers unique.

alter table public.profiles
  add column if not exists email text;

update public.profiles
set email = lower(btrim(email))
where email is not null;

update public.profiles
set mobile_number = regexp_replace(mobile_number, '\D', '', 'g')
where mobile_number is not null;

alter table public.profiles
  drop constraint if exists profiles_email_required_check;

alter table public.profiles
  add constraint profiles_email_required_check
  check (email is not null and btrim(email) <> '')
  not valid;

create unique index if not exists profiles_email_lower_unique_idx
  on public.profiles ((lower(email)))
  where email is not null and btrim(email) <> '';

create unique index if not exists profiles_mobile_number_unique_idx
  on public.profiles (mobile_number)
  where mobile_number is not null and btrim(mobile_number) <> '';

create or replace function public.signup_identifier_exists(
  _email text,
  _mobile_number text
)
returns table(email_exists boolean, mobile_exists boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    exists (
      select 1
      from public.profiles p
      where lower(p.email) = lower(btrim(_email))
    ) as email_exists,
    exists (
      select 1
      from public.profiles p
      where p.mobile_number = regexp_replace(_mobile_number, '\D', '', 'g')
    ) as mobile_exists
$$;

revoke all on function public.signup_identifier_exists(text, text) from public;
grant execute on function public.signup_identifier_exists(text, text) to anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_village_id uuid;
  v_gender text;
  v_is_female boolean;
  v_mobile_number text;
  v_email text;
begin
  select id into v_village_id from public.villages where is_active = true limit 1;

  v_gender := new.raw_user_meta_data->>'gender';
  v_is_female := (lower(v_gender) = 'female');
  v_mobile_number := regexp_replace(coalesce(new.raw_user_meta_data->>'mobile_number', ''), '\D', '', 'g');
  v_email := lower(btrim(coalesce(new.raw_user_meta_data->>'real_email', '')));

  insert into public.profiles (
    user_id, full_name, mobile_number, email, gender, village_id,
    status, show_mobile, show_email, show_occupation
  )
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data->>'full_name'), ''), 'New User'),
    nullif(v_mobile_number, ''),
    nullif(v_email, ''),
    v_gender,
    coalesce((new.raw_user_meta_data->>'village_id')::uuid, v_village_id),
    'pending',
    not v_is_female,
    not v_is_female,
    true
  )
  on conflict (user_id) do update
  set
    full_name = excluded.full_name,
    mobile_number = excluded.mobile_number,
    email = excluded.email,
    gender = excluded.gender,
    village_id = excluded.village_id,
    show_mobile = excluded.show_mobile,
    show_email = excluded.show_email,
    show_occupation = excluded.show_occupation;

  return new;
end;
$$;
