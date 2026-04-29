-- Fix 403 responses on the document library by adding API grants and
-- replacing brittle document policies with SECURITY DEFINER helper checks.

grant select, insert, update, delete on public.village_document_folders to authenticated;
grant select, insert, update, delete on public.village_documents to authenticated;

create or replace function public.can_view_village_documents(_village_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'moderator')
    or exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id = _village_id
    )
$$;

create or replace function public.can_manage_village_documents(_village_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    (
      public.has_role(auth.uid(), 'super_admin')
      or public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'moderator')
    )
    and (
      public.has_role(auth.uid(), 'super_admin')
      or exists (
        select 1
        from public.profiles p
        where p.user_id = auth.uid()
          and p.status = 'active'
          and (p.village_id = _village_id or p.village_id is null)
      )
    )
$$;

create or replace function public.can_delete_village_documents(_village_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    (
      public.has_role(auth.uid(), 'super_admin')
      or public.has_role(auth.uid(), 'admin')
    )
    and (
      public.has_role(auth.uid(), 'super_admin')
      or exists (
        select 1
        from public.profiles p
        where p.user_id = auth.uid()
          and p.status = 'active'
          and (p.village_id = _village_id or p.village_id is null)
      )
    )
$$;

create or replace function public.can_view_village_document_path(_object_name text)
returns boolean
language sql
stable
security definer
set search_path = public, storage
as $$
  select case
    when (storage.foldername(_object_name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_view_village_documents(((storage.foldername(_object_name))[1])::uuid)
    else false
  end
$$;

create or replace function public.can_manage_village_document_path(_object_name text)
returns boolean
language sql
stable
security definer
set search_path = public, storage
as $$
  select case
    when (storage.foldername(_object_name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_manage_village_documents(((storage.foldername(_object_name))[1])::uuid)
    else false
  end
$$;

create or replace function public.can_delete_village_document_path(_object_name text)
returns boolean
language sql
stable
security definer
set search_path = public, storage
as $$
  select case
    when (storage.foldername(_object_name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.can_delete_village_documents(((storage.foldername(_object_name))[1])::uuid)
    else false
  end
$$;

drop policy if exists "Active village users can view document folders" on public.village_document_folders;
drop policy if exists "Active village users can create document folders" on public.village_document_folders;
drop policy if exists "Active village admins can create document folders" on public.village_document_folders;
drop policy if exists "Admins and moderators can update document folders" on public.village_document_folders;
drop policy if exists "Admins can delete document folders" on public.village_document_folders;

create policy "Village document folders are viewable"
  on public.village_document_folders
  for select
  to authenticated
  using (public.can_view_village_documents(village_id));

create policy "Village document folders are manageable"
  on public.village_document_folders
  for insert
  to authenticated
  with check (
    auth.uid() = created_by
    and public.can_manage_village_documents(village_id)
  );

create policy "Village document folders are editable"
  on public.village_document_folders
  for update
  to authenticated
  using (public.can_manage_village_documents(village_id))
  with check (public.can_manage_village_documents(village_id));

create policy "Village document folders are deletable by admins"
  on public.village_document_folders
  for delete
  to authenticated
  using (public.can_delete_village_documents(village_id));

drop policy if exists "Active village users can view documents" on public.village_documents;
drop policy if exists "Active village users can upload documents" on public.village_documents;
drop policy if exists "Active village admins can upload documents" on public.village_documents;
drop policy if exists "Admins and moderators can update documents" on public.village_documents;
drop policy if exists "Admins can delete documents" on public.village_documents;

create policy "Village documents are viewable"
  on public.village_documents
  for select
  to authenticated
  using (public.can_view_village_documents(village_id));

create policy "Village documents are uploadable by managers"
  on public.village_documents
  for insert
  to authenticated
  with check (
    auth.uid() = uploaded_by
    and public.can_manage_village_documents(village_id)
  );

create policy "Village documents are editable by managers"
  on public.village_documents
  for update
  to authenticated
  using (public.can_manage_village_documents(village_id))
  with check (public.can_manage_village_documents(village_id));

create policy "Village documents are deletable by admins"
  on public.village_documents
  for delete
  to authenticated
  using (public.can_delete_village_documents(village_id));

drop policy if exists "Village users can read their document files" on storage.objects;
drop policy if exists "Village users can upload document files" on storage.objects;
drop policy if exists "Village admins can upload document files" on storage.objects;
drop policy if exists "Admins and moderators can update document files" on storage.objects;
drop policy if exists "Admins can delete document files" on storage.objects;

create policy "Village users can read their document files"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'documents'
    and public.can_view_village_document_path(name)
  );

create policy "Village managers can upload document files"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'documents'
    and public.can_manage_village_document_path(name)
  );

create policy "Village managers can update document files"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'documents'
    and public.can_manage_village_document_path(name)
  );

create policy "Village admins can delete document files"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'documents'
    and public.can_delete_village_document_path(name)
  );
