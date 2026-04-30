alter table public.villages
  add column if not exists app_download_url text,
  add column if not exists app_version text,
  add column if not exists app_release_notes text,
  add column if not exists app_released_at timestamptz;

insert into storage.buckets (id, name, public)
values ('app-releases', 'app-releases', true)
on conflict (id) do update set public = true;

drop policy if exists "Anyone can download app releases" on storage.objects;
create policy "Anyone can download app releases"
  on storage.objects
  for select
  using (bucket_id = 'app-releases');

drop policy if exists "Admins can upload app releases" on storage.objects;
create policy "Admins can upload app releases"
  on storage.objects
  for insert
  with check (
    bucket_id = 'app-releases'
    and (
      public.has_role(auth.uid(), 'super_admin'::public.app_role)
      or public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );

drop policy if exists "Admins can update app releases" on storage.objects;
create policy "Admins can update app releases"
  on storage.objects
  for update
  using (
    bucket_id = 'app-releases'
    and (
      public.has_role(auth.uid(), 'super_admin'::public.app_role)
      or public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );

drop policy if exists "Admins can delete app releases" on storage.objects;
create policy "Admins can delete app releases"
  on storage.objects
  for delete
  using (
    bucket_id = 'app-releases'
    and (
      public.has_role(auth.uid(), 'super_admin'::public.app_role)
      or public.has_role(auth.uid(), 'admin'::public.app_role)
    )
  );
