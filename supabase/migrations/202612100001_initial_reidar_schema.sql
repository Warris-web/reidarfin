-- REIDAR multi-tenant foundation: identity, organisations, rights and finance.
-- Apply this migration in Supabase SQL Editor or with the Supabase CLI.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  organisation_type text not null default 'label' check (organisation_type in ('label','publisher','distributor','management','independent','other')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.organisation_members (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('org_owner','org_admin','finance_manager','accountant','rights_manager','reviewer','artist','producer','songwriter','contributor','developer')),
  status text not null default 'active' check (status in ('invited','active','suspended')),
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organisation_id, user_id)
);

create table if not exists public.organisation_invitations (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  email text not null,
  role text not null check (role in ('org_admin','finance_manager','accountant','rights_manager','reviewer','artist','producer','songwriter','contributor','developer')),
  token_hash text not null unique,
  invited_by uuid not null references auth.users(id),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.contributors (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  display_name text not null,
  email text,
  contributor_type text not null check (contributor_type in ('artist','producer','songwriter','label','publisher','other')),
  created_at timestamptz not null default now(),
  unique (organisation_id, email)
);

create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  title text not null,
  artist_name text,
  isrc text,
  iswc text,
  asset_type text not null default 'recording' check (asset_type in ('recording','composition','album','other')),
  status text not null default 'draft' check (status in ('draft','active','archived')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organisation_id, isrc)
);

create table if not exists public.rights_splits (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  version integer not null,
  effective_from date not null,
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','superseded','rejected')),
  total_percentage numeric(7,4) not null default 0,
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  unique (asset_id, version)
);

create table if not exists public.rights_split_lines (
  id uuid primary key default gen_random_uuid(),
  split_id uuid not null references public.rights_splits(id) on delete cascade,
  contributor_id uuid not null references public.contributors(id),
  role text not null,
  percentage numeric(7,4) not null check (percentage >= 0 and percentage <= 100),
  created_at timestamptz not null default now(),
  unique (split_id, contributor_id, role)
);

create table if not exists public.royalty_reports (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  source_name text not null,
  reporting_period_start date,
  reporting_period_end date,
  currency char(3) not null default 'USD',
  storage_path text,
  status text not null default 'uploaded' check (status in ('uploaded','processing','review_required','approved','rejected','failed')),
  uploaded_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.royalty_transactions (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  report_id uuid references public.royalty_reports(id) on delete set null,
  asset_id uuid references public.assets(id) on delete set null,
  contributor_id uuid references public.contributors(id) on delete set null,
  gross_amount numeric(20,6) not null,
  currency char(3) not null,
  territory text,
  usage_type text,
  source_reference text,
  period_start date,
  period_end date,
  created_at timestamptz not null default now()
);

create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  contributor_id uuid references public.contributors(id) on delete set null,
  transaction_reference text not null,
  entry_type text not null check (entry_type in ('credit','debit','adjustment','settlement')),
  amount numeric(20,6) not null check (amount >= 0),
  currency char(3) not null,
  description text not null,
  source_type text,
  source_id uuid,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organisation_id, transaction_reference)
);

create table if not exists public.payment_batches (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  batch_reference text not null unique,
  currency char(3) not null,
  total_amount numeric(20,6) not null check (total_amount >= 0),
  status text not null default 'draft' check (status in ('draft','pending_approval','approved','processing','partially_paid','paid','failed','cancelled')),
  stripe_checkout_session_id text unique,
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.payment_batches(id) on delete cascade,
  contributor_id uuid not null references public.contributors(id),
  amount numeric(20,6) not null check (amount >= 0),
  currency char(3) not null,
  status text not null default 'pending' check (status in ('pending','approved','processing','paid','failed','on_hold')),
  settlement_reference text,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (batch_id, contributor_id)
);

create table if not exists public.statements (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  contributor_id uuid not null references public.contributors(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  currency char(3) not null,
  total_earned numeric(20,6) not null default 0,
  total_paid numeric(20,6) not null default 0,
  storage_path text,
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  actor_id uuid references auth.users(id),
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_members_user on public.organisation_members(user_id, status);
create index if not exists idx_contributors_user on public.contributors(user_id);
create index if not exists idx_assets_org on public.assets(organisation_id);
create index if not exists idx_splits_asset on public.rights_splits(asset_id, version desc);
create index if not exists idx_royalty_transactions_contributor on public.royalty_transactions(contributor_id, created_at desc);
create index if not exists idx_ledger_contributor on public.ledger_entries(contributor_id, created_at desc);
create index if not exists idx_payment_batches_org on public.payment_batches(organisation_id, created_at desc);
create index if not exists idx_statements_contributor on public.statements(contributor_id, period_end desc);
create index if not exists idx_audit_logs_org on public.audit_logs(organisation_id, created_at desc);

create or replace function public.is_org_member(target_org uuid)
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.organisation_members m where m.organisation_id = target_org and m.user_id = auth.uid() and m.status = 'active'); $$;

create or replace function public.has_org_role(target_org uuid, allowed_roles text[])
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.organisation_members m where m.organisation_id = target_org and m.user_id = auth.uid() and m.status = 'active' and m.role = any(allowed_roles)); $$;

create or replace function public.validate_reidar_split_relationships()
returns trigger language plpgsql security definer set search_path = public
as $$
declare split_org uuid; contributor_org uuid;
begin
  select organisation_id into split_org from public.rights_splits where id = new.split_id;
  select organisation_id into contributor_org from public.contributors where id = new.contributor_id;
  if split_org is null or contributor_org is null or split_org <> contributor_org then
    raise exception 'Split lines and contributors must belong to the same organisation';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_reidar_split_relationships on public.rights_split_lines;
create trigger validate_reidar_split_relationships before insert or update on public.rights_split_lines
for each row execute procedure public.validate_reidar_split_relationships();

create or replace function public.validate_reidar_split_asset_relationship()
returns trigger language plpgsql security definer set search_path = public
as $$
declare asset_org uuid;
begin
  select organisation_id into asset_org from public.assets where id = new.asset_id;
  if asset_org is null or asset_org <> new.organisation_id then
    raise exception 'A rights split and its asset must belong to the same organisation';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_reidar_split_asset_relationship on public.rights_splits;
create trigger validate_reidar_split_asset_relationship before insert or update on public.rights_splits
for each row execute procedure public.validate_reidar_split_asset_relationship();

create or replace function public.can_read_split(target_split uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.rights_splits s
    where s.id = target_split and (
      public.has_org_role(s.organisation_id, array['org_owner','org_admin','finance_manager','accountant','rights_manager','reviewer'])
      or exists (select 1 from public.rights_split_lines l join public.contributors c on c.id = l.contributor_id where l.split_id = s.id and c.user_id = auth.uid())
    )
  );
$$;

create or replace function public.can_manage_split(target_split uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.rights_splits s
    where s.id = target_split and public.has_org_role(s.organisation_id, array['org_owner','org_admin','rights_manager'])
  );
$$;

create or replace function public.handle_new_reidar_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare new_org_id uuid; org_name text; org_type text; person_name text;
begin
  person_name := coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1));
  insert into public.profiles (id, full_name, email) values (new.id, person_name, new.email) on conflict (id) do update set full_name = excluded.full_name, email = excluded.email;
  org_name := nullif(trim(new.raw_user_meta_data->>'organisation_name'), '');
  if org_name is not null then
    org_type := coalesce(nullif(new.raw_user_meta_data->>'organisation_type',''), 'label');
    if org_type not in ('label','publisher','distributor','management','independent','other') then org_type := 'other'; end if;
    insert into public.organisations (name, organisation_type, created_by) values (org_name, org_type, new.id) returning id into new_org_id;
    insert into public.organisation_members (organisation_id, user_id, role, status) values (new_org_id, new.id, 'org_owner', 'active');
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_reidar on auth.users;
create trigger on_auth_user_created_reidar after insert on auth.users for each row execute procedure public.handle_new_reidar_user();

-- Enable RLS on all tenant-owned data.
do $$ declare t text; begin
  foreach t in array array['profiles','organisations','organisation_members','organisation_invitations','contributors','assets','rights_splits','rights_split_lines','royalty_reports','royalty_transactions','ledger_entries','payment_batches','payment_allocations','statements','audit_logs'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy "Users can read own profile" on public.profiles for select using (id = auth.uid());
create policy "Members can view teammate profiles" on public.profiles for select using (
  exists (
    select 1 from public.organisation_members mine
    join public.organisation_members teammate on teammate.organisation_id = mine.organisation_id
    where mine.user_id = auth.uid() and mine.status = 'active'
      and teammate.user_id = profiles.id and teammate.status = 'active'
  )
);
create policy "Members can read their organisations" on public.organisations for select using (public.is_org_member(id));
create policy "Owners and admins can update organisations" on public.organisations for update using (public.has_org_role(id, array['org_owner','org_admin'])) with check (public.has_org_role(id, array['org_owner','org_admin']));
create policy "Members can read organisation membership" on public.organisation_members for select using (public.is_org_member(organisation_id));
-- Membership changes are performed by trusted invitation acceptance / administration flows, not direct client writes.
create policy "Admins can manage invitations" on public.organisation_invitations for all using (public.has_org_role(organisation_id, array['org_owner','org_admin'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin']));

create policy "Members can read contributors" on public.contributors for select using (public.is_org_member(organisation_id));
create policy "Rights and admins manage contributors" on public.contributors for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager']));
create policy "Members can read assets" on public.assets for select using (public.is_org_member(organisation_id));
create policy "Rights and admins manage assets" on public.assets for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager']));
create policy "Members can read splits" on public.rights_splits for select using (public.can_read_split(id));
create policy "Rights managers create split versions" on public.rights_splits for insert with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager']));
create policy "Approvers update splits" on public.rights_splits for update using (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager','reviewer'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager','reviewer']));
create policy "Members can read split lines" on public.rights_split_lines for select using (public.can_read_split(split_id) and (public.has_org_role((select s.organisation_id from public.rights_splits s where s.id = split_id), array['org_owner','org_admin','finance_manager','accountant','rights_manager','reviewer']) or exists (select 1 from public.contributors c where c.id = contributor_id and c.user_id = auth.uid())));
create policy "Rights managers manage split lines" on public.rights_split_lines for all using (public.can_manage_split(split_id)) with check (public.can_manage_split(split_id));

create policy "Finance roles read royalty reports" on public.royalty_reports for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer']));
create policy "Finance roles upload royalty reports" on public.royalty_reports for insert with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant']));
create policy "Finance roles read royalty transactions" on public.royalty_transactions for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer']));
create policy "Finance roles manage royalty transactions" on public.royalty_transactions for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant']));
create policy "Finance roles read ledger" on public.ledger_entries for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer']));
create policy "Finance roles write ledger" on public.ledger_entries for insert with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant']));
create policy "Finance roles read batches" on public.payment_batches for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer']));
create policy "Finance roles create batches" on public.payment_batches for insert with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant']));
create policy "Approvers update batches" on public.payment_batches for update using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','reviewer'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','reviewer']));
create policy "Finance roles read allocations" on public.payment_allocations for select using (exists (select 1 from public.payment_batches b where b.id = batch_id and public.has_org_role(b.organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer'])));
create policy "Finance roles manage allocations" on public.payment_allocations for all using (exists (select 1 from public.payment_batches b where b.id = batch_id and public.has_org_role(b.organisation_id, array['org_owner','org_admin','finance_manager','accountant']))) with check (exists (select 1 from public.payment_batches b where b.id = batch_id and public.has_org_role(b.organisation_id, array['org_owner','org_admin','finance_manager','accountant'])));
create policy "Members and contributor can read statements" on public.statements for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer']) or exists (select 1 from public.contributors c where c.id = contributor_id and c.user_id = auth.uid()));
create policy "Finance roles publish statements" on public.statements for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant']));
create policy "Admins can read audit logs" on public.audit_logs for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','reviewer']));
create policy "Authenticated members can append audit logs" on public.audit_logs for insert with check (public.is_org_member(organisation_id) and actor_id = auth.uid());

-- Contributors can see only their own royalty transactions and ledger entries.
create policy "Contributors read own royalty transactions" on public.royalty_transactions for select using (exists (select 1 from public.contributors c where c.id = contributor_id and c.user_id = auth.uid()));
create policy "Contributors read own ledger entries" on public.ledger_entries for select using (exists (select 1 from public.contributors c where c.id = contributor_id and c.user_id = auth.uid()));
create policy "Contributors read own payment allocations" on public.payment_allocations for select using (exists (select 1 from public.contributors c where c.id = contributor_id and c.user_id = auth.uid()));

-- Storage bucket for royalty source files and generated statements.
insert into storage.buckets (id, name, public) values ('reidar-private', 'reidar-private', false) on conflict (id) do nothing;
create policy "Organisation members read private REIDAR files" on storage.objects for select using (bucket_id = 'reidar-private' and (storage.foldername(name))[1] in (select m.organisation_id::text from public.organisation_members m where m.user_id = auth.uid() and m.status = 'active'));
create policy "Finance users upload private REIDAR files" on storage.objects for insert with check (bucket_id = 'reidar-private' and (storage.foldername(name))[1] in (select m.organisation_id::text from public.organisation_members m where m.user_id = auth.uid() and m.status = 'active' and m.role in ('org_owner','org_admin','finance_manager','accountant')));
