-- Create RPC function to safely retrieve password reset target info for anon users bypassing RLS

create or replace function public.get_password_reset_info(_email text)
returns table(user_id uuid, mobile_number text, real_email text)
language sql
stable
security definer
set search_path = public
as $$
  select p.user_id, p.mobile_number, p.email as real_email
  from public.profiles p
  where lower(p.email) = lower(btrim(_email))
  limit 1;
$$;

revoke all on function public.get_password_reset_info(text) from public;
grant execute on function public.get_password_reset_info(text) to anon, authenticated;
