-- Enables audio statuses and keeps expired statuses from staying visible in the DB.
-- Cloudinary files are permanently destroyed by the village-status-cleanup and
-- village-status-delete Edge Functions before the row is removed.

alter table public.village_statuses
  drop constraint if exists village_statuses_media_type_check;

alter table public.village_statuses
  add constraint village_statuses_media_type_check
  check (media_type is null or media_type in ('image', 'video', 'audio'));

create index if not exists idx_village_statuses_expired
  on public.village_statuses(expires_at);

create or replace function public.delete_expired_village_status_rows()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  delete from public.village_statuses
  where expires_at <= now();

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.delete_expired_village_status_rows() from public;
grant execute on function public.delete_expired_village_status_rows() to service_role;
