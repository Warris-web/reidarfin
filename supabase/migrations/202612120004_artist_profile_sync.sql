-- Artist profile linking and repeatable catalogue synchronisation.
create table if not exists public.artist_platform_profiles (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  contributor_id uuid references public.contributors(id) on delete set null,
  artist_name text not null,
  platform text not null check (platform in ('spotify','apple_music')),
  external_artist_id text not null,
  external_url text,
  artwork_url text,
  source_payload jsonb not null default '{}'::jsonb,
  link_status text not null default 'confirmed' check (link_status in ('pending','confirmed','disconnected')),
  linked_by uuid references auth.users(id),
  linked_at timestamptz not null default now(),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organisation_id, platform, external_artist_id)
);

create table if not exists public.catalogue_sync_runs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  artist_profile_id uuid not null references public.artist_platform_profiles(id) on delete restrict,
  platform text not null check (platform in ('spotify','apple_music')),
  status text not null check (status in ('running','completed','partial','failed')),
  albums_seen integer not null default 0,
  tracks_seen integer not null default 0,
  tracks_saved integer not null default 0,
  error_message text,
  started_by uuid references auth.users(id),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.imported_catalogue_items (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  artist_profile_id uuid not null references public.artist_platform_profiles(id) on delete restrict,
  sync_run_id uuid not null references public.catalogue_sync_runs(id) on delete restrict,
  platform text not null check (platform in ('spotify','apple_music')),
  entity_type text not null check (entity_type in ('album','track')),
  external_id text not null,
  title text not null,
  artist_name text,
  album_name text,
  release_date text,
  isrc text,
  artwork_url text,
  platform_url text,
  source_payload jsonb not null default '{}'::jsonb,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (organisation_id, platform, entity_type, external_id)
);

create index if not exists idx_artist_platform_profiles_org on public.artist_platform_profiles(organisation_id, platform, link_status);
create index if not exists idx_catalogue_sync_runs_profile on public.catalogue_sync_runs(artist_profile_id, started_at desc);
create index if not exists idx_imported_catalogue_items_profile on public.imported_catalogue_items(artist_profile_id, entity_type, title);

alter table public.artist_platform_profiles enable row level security;
alter table public.catalogue_sync_runs enable row level security;
alter table public.imported_catalogue_items enable row level security;

create policy "Members read linked artist profiles" on public.artist_platform_profiles for select using (public.is_org_member(organisation_id));
create policy "Rights roles manage linked artist profiles" on public.artist_platform_profiles for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager']));
create policy "Members read catalogue sync runs" on public.catalogue_sync_runs for select using (public.is_org_member(organisation_id));
create policy "Rights roles manage catalogue sync runs" on public.catalogue_sync_runs for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager']));
create policy "Members read imported catalogue items" on public.imported_catalogue_items for select using (public.is_org_member(organisation_id));
create policy "Rights roles manage imported catalogue items" on public.imported_catalogue_items for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager']));
