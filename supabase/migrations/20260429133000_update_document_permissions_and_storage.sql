-- Tighten document-library permissions after initial rollout:
-- admins/super admins/moderators can add, all active village users can view,
-- only admins/super admins can permanently delete Supabase-backed files.

alter table public.village_documents
  add column if not exists file_url text,
  add column if not exists storage_provider text not null default 'supabase';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'village_documents_storage_provider_check'
      and conrelid = 'public.village_documents'::regclass
  ) then
    alter table public.village_documents
      add constraint village_documents_storage_provider_check
      check (storage_provider in ('supabase', 'cloudinary'));
  end if;
end $$;

drop policy if exists "Active village users can create document folders" on public.village_document_folders;
drop policy if exists "Folder owners and admins can update document folders" on public.village_document_folders;
drop policy if exists "Admins and moderators can update document folders" on public.village_document_folders;
drop policy if exists "Folder owners and admins can delete document folders" on public.village_document_folders;
drop policy if exists "Admins can delete document folders" on public.village_document_folders;

create policy "Active village admins can create document folders"
  on public.village_document_folders
  for insert
  with check (
    auth.uid() = created_by
    and (
      public.has_role(auth.uid(), 'super_admin')
      or public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'moderator')
    )
    and exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id = village_document_folders.village_id
    )
  );

create policy "Admins and moderators can update document folders"
  on public.village_document_folders
  for update
  using (
    public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'moderator')
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id = village_document_folders.village_id
    )
  );

create policy "Admins can delete document folders"
  on public.village_document_folders
  for delete
  using (
    public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'admin')
  );

drop policy if exists "Active village users can upload documents" on public.village_documents;
drop policy if exists "Document owners and admins can update documents" on public.village_documents;
drop policy if exists "Admins and moderators can update documents" on public.village_documents;
drop policy if exists "Document owners and admins can delete documents" on public.village_documents;
drop policy if exists "Admins can delete documents" on public.village_documents;

create policy "Active village admins can upload documents"
  on public.village_documents
  for insert
  with check (
    auth.uid() = uploaded_by
    and (
      public.has_role(auth.uid(), 'super_admin')
      or public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'moderator')
    )
    and exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id = village_documents.village_id
    )
  );

create policy "Admins and moderators can update documents"
  on public.village_documents
  for update
  using (
    public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'moderator')
  )
  with check (
    exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id = village_documents.village_id
    )
  );

create policy "Admins can delete documents"
  on public.village_documents
  for delete
  using (
    public.has_role(auth.uid(), 'super_admin')
    or public.has_role(auth.uid(), 'admin')
  );

drop policy if exists "Village users can upload document files" on storage.objects;
drop policy if exists "Document owners and admins can update document files" on storage.objects;
drop policy if exists "Admins and moderators can update document files" on storage.objects;
drop policy if exists "Document owners and admins can delete document files" on storage.objects;
drop policy if exists "Admins can delete document files" on storage.objects;

create policy "Village admins can upload document files"
  on storage.objects
  for insert
  with check (
    bucket_id = 'documents'
    and (
      public.has_role(auth.uid(), 'super_admin')
      or public.has_role(auth.uid(), 'admin')
      or public.has_role(auth.uid(), 'moderator')
    )
    and exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id::text = (storage.foldername(name))[1]
    )
  );

create policy "Admins and moderators can update document files"
  on storage.objects
  for update
  using (
    bucket_id = 'documents'
    and exists (
      select 1
      from public.village_documents d
      where d.file_path = storage.objects.name
        and (
          public.has_role(auth.uid(), 'super_admin')
          or public.has_role(auth.uid(), 'admin')
          or public.has_role(auth.uid(), 'moderator')
        )
    )
  );

create policy "Admins can delete document files"
  on storage.objects
  for delete
  using (
    bucket_id = 'documents'
    and exists (
      select 1
      from public.village_documents d
      where d.file_path = storage.objects.name
        and (
          public.has_role(auth.uid(), 'super_admin')
          or public.has_role(auth.uid(), 'admin')
        )
    )
  );
