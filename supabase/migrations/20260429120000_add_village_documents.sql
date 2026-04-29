-- Village document library: folders, file metadata, and private storage access.

create table if not exists public.village_document_folders (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id) on delete cascade,
  parent_id uuid references public.village_document_folders(id) on delete cascade,
  name text not null,
  created_by uuid not null references public.profiles(user_id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint village_document_folders_name_not_empty check (length(trim(name)) > 0)
);

create table if not exists public.village_documents (
  id uuid primary key default gen_random_uuid(),
  village_id uuid not null references public.villages(id) on delete cascade,
  folder_id uuid references public.village_document_folders(id) on delete set null,
  uploaded_by uuid not null references public.profiles(user_id) on delete cascade,
  title text not null,
  file_name text not null,
  file_path text not null unique,
  file_url text,
  storage_provider text not null default 'supabase',
  file_type text,
  file_size bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint village_documents_title_not_empty check (length(trim(title)) > 0),
  constraint village_documents_storage_provider_check check (storage_provider in ('supabase', 'cloudinary'))
);

alter table public.village_document_folders enable row level security;
alter table public.village_documents enable row level security;

create policy "Active village users can view document folders"
  on public.village_document_folders
  for select
  using (
    exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id = village_document_folders.village_id
    )
  );

create policy "Active village users can create document folders"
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

create policy "Active village users can view documents"
  on public.village_documents
  for select
  using (
    exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id = village_documents.village_id
    )
  );

create policy "Active village users can upload documents"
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

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'documents') then
    insert into storage.buckets (id, name, public) values ('documents', 'documents', false);
  end if;
end $$;

create policy "Village users can read their document files"
  on storage.objects
  for select
  using (
    bucket_id = 'documents'
    and exists (
      select 1
      from public.profiles p
      where p.user_id = auth.uid()
        and p.status = 'active'
        and p.village_id::text = (storage.foldername(name))[1]
    )
  );

create policy "Village users can upload document files"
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

create trigger update_village_document_folders_updated_at
  before update on public.village_document_folders
  for each row execute function public.update_updated_at_column();

create trigger update_village_documents_updated_at
  before update on public.village_documents
  for each row execute function public.update_updated_at_column();

create index if not exists idx_village_document_folders_village_parent
  on public.village_document_folders(village_id, parent_id);

create unique index if not exists idx_village_document_folders_unique_name
  on public.village_document_folders(village_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(name)));

create index if not exists idx_village_documents_village_folder
  on public.village_documents(village_id, folder_id);

create index if not exists idx_village_documents_uploaded_by
  on public.village_documents(uploaded_by);
