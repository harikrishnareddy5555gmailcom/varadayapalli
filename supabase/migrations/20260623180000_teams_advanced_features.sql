-- ═══════════════════════════════════════════════════════════════════════════
-- Teams Advanced Features Migration
-- Adds: privacy, media gallery, announcements, polls, join requests
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Add privacy column to teams ──────────────────────────────────────────
alter table public.teams
  add column if not exists privacy text not null default 'public'
    check (privacy in ('public', 'private', 'secret'));

alter table public.teams
  add column if not exists cover_url text;

-- ── 2. Team media gallery ────────────────────────────────────────────────────
create table if not exists public.team_media (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams(id) on delete cascade,
  uploader_id uuid not null references public.profiles(user_id) on delete cascade,
  media_url   text not null,
  media_type  text not null check (media_type in ('image', 'video')),
  caption     text,
  file_name   text,
  file_size   bigint,
  duration    float,           -- seconds, for videos
  created_at  timestamptz not null default now()
);

create index if not exists team_media_team_id_idx on public.team_media (team_id, created_at desc);

-- ── 3. Team announcements ────────────────────────────────────────────────────
create table if not exists public.team_announcements (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams(id) on delete cascade,
  author_id   uuid not null references public.profiles(user_id) on delete cascade,
  content     text not null check (length(trim(content)) > 0 and length(content) <= 2000),
  is_urgent   boolean not null default false,
  is_pinned   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists team_announcements_team_id_idx
  on public.team_announcements (team_id, created_at desc);

-- ── 4. Team polls ────────────────────────────────────────────────────────────
create table if not exists public.team_polls (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams(id) on delete cascade,
  author_id   uuid not null references public.profiles(user_id) on delete cascade,
  question    text not null check (length(trim(question)) > 0 and length(question) <= 500),
  options     jsonb not null default '[]'::jsonb,  -- [{id, text}]
  ends_at     timestamptz,
  is_closed   boolean not null default false,
  created_at  timestamptz not null default now()
);

create table if not exists public.team_poll_votes (
  id        uuid primary key default gen_random_uuid(),
  poll_id   uuid not null references public.team_polls(id) on delete cascade,
  user_id   uuid not null references public.profiles(user_id) on delete cascade,
  option_id text not null,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id)   -- one vote per user per poll
);

create index if not exists team_polls_team_id_idx on public.team_polls (team_id, created_at desc);
create index if not exists team_poll_votes_poll_id_idx on public.team_poll_votes (poll_id);

-- ── 5. Join requests ─────────────────────────────────────────────────────────
create table if not exists public.team_join_requests (
  id          uuid primary key default gen_random_uuid(),
  team_id     uuid not null references public.teams(id) on delete cascade,
  user_id     uuid not null references public.profiles(user_id) on delete cascade,
  message     text,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  reviewed_by uuid references public.profiles(user_id) on delete set null,
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz,
  unique (team_id, user_id)
);

create index if not exists team_join_requests_team_id_idx
  on public.team_join_requests (team_id, status, created_at desc);

-- ── 6. Grants ────────────────────────────────────────────────────────────────
grant select, insert, update, delete on public.team_media          to authenticated;
grant select, insert, update, delete on public.team_announcements  to authenticated;
grant select, insert, update, delete on public.team_polls          to authenticated;
grant select, insert, delete         on public.team_poll_votes     to authenticated;
grant select, insert, update, delete on public.team_join_requests  to authenticated;

-- ── 7. RLS ───────────────────────────────────────────────────────────────────
alter table public.team_media          enable row level security;
alter table public.team_announcements  enable row level security;
alter table public.team_polls          enable row level security;
alter table public.team_poll_votes     enable row level security;
alter table public.team_join_requests  enable row level security;

-- Team media: village members can read; uploader + admins can delete
create policy "Members can view team media"
  on public.team_media for select to authenticated
  using (auth.uid() is not null);

create policy "Members can upload team media"
  on public.team_media for insert to authenticated
  with check (auth.uid() = uploader_id);

create policy "Uploaders and admins can delete team media"
  on public.team_media for delete to authenticated
  using (auth.uid() = uploader_id or public.is_team_admin());

-- Team announcements
create policy "Members can view announcements"
  on public.team_announcements for select to authenticated
  using (auth.uid() is not null);

create policy "Admins can manage announcements"
  on public.team_announcements for all to authenticated
  using (public.is_team_admin())
  with check (public.is_team_admin());

-- Team polls
create policy "Members can view polls"
  on public.team_polls for select to authenticated
  using (auth.uid() is not null);

create policy "Admins can manage polls"
  on public.team_polls for all to authenticated
  using (public.is_team_admin())
  with check (public.is_team_admin());

-- Poll votes
create policy "Members can view poll votes"
  on public.team_poll_votes for select to authenticated
  using (auth.uid() is not null);

create policy "Users can vote once"
  on public.team_poll_votes for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users can change their vote"
  on public.team_poll_votes for delete to authenticated
  using (auth.uid() = user_id);

-- Join requests
create policy "Users can see own requests and admins see all"
  on public.team_join_requests for select to authenticated
  using (auth.uid() = user_id or public.is_team_admin());

create policy "Users can submit join requests"
  on public.team_join_requests for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Admins can review join requests"
  on public.team_join_requests for update to authenticated
  using (public.is_team_admin())
  with check (public.is_team_admin());

create policy "Users can withdraw own requests"
  on public.team_join_requests for delete to authenticated
  using (auth.uid() = user_id or public.is_team_admin());

-- ── 8. Storage bucket for team media ─────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'team-media',
  'team-media',
  true,
  52428800,   -- 50 MB limit
  array['image/jpeg','image/png','image/gif','image/webp','video/mp4','video/webm','video/quicktime']
)
on conflict (id) do nothing;

-- Storage RLS
create policy "Authenticated users can upload team media"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'team-media' and auth.uid() is not null);

create policy "Anyone can view team media"
  on storage.objects for select to authenticated
  using (bucket_id = 'team-media');

create policy "Uploaders can delete their team media"
  on storage.objects for delete to authenticated
  using (bucket_id = 'team-media' and (storage.foldername(name))[1] = auth.uid()::text);
