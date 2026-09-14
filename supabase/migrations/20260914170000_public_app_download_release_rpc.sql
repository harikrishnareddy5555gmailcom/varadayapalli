create or replace function public.get_public_app_release()
returns table (
  name text,
  app_download_url text,
  app_version text,
  app_release_notes text,
  app_released_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    v.name,
    v.app_download_url,
    v.app_version,
    v.app_release_notes,
    v.app_released_at
  from public.villages v
  where v.is_active = true
    and v.app_download_url is not null
  order by v.app_released_at desc nulls last, v.updated_at desc
  limit 1;
$$;

revoke all on function public.get_public_app_release() from public;
grant execute on function public.get_public_app_release() to anon, authenticated;
