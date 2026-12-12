-- REIDAR submission features: rights separation, royalty processing, integrations and AI credit.
-- Existing split records are deliberately classified as unclassified for human review.

alter table public.rights_splits
  add column if not exists rights_category text not null default 'unclassified'
    check (rights_category in ('master','publishing','unclassified')),
  add column if not exists territory text not null default 'Worldwide',
  add column if not exists agreement_reference text,
  add column if not exists dispute_status text not null default 'clear'
    check (dispute_status in ('clear','incomplete','disputed','conflicting')),
  add column if not exists submitted_at timestamptz;

alter table public.rights_split_lines
  add column if not exists writer_ipi text,
  add column if not exists publisher_name text;

create table if not exists public.rights_agreements (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  rights_category text not null check (rights_category in ('master','publishing')),
  agreement_reference text not null,
  title text not null,
  territory text not null default 'Worldwide',
  effective_from date not null,
  effective_to date,
  storage_path text,
  status text not null default 'draft' check (status in ('draft','active','expired','superseded','disputed')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (organisation_id, agreement_reference)
);

create table if not exists public.rights_split_history (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  split_id uuid not null references public.rights_splits(id) on delete restrict,
  version integer not null,
  rights_category text not null check (rights_category in ('master','publishing','unclassified')),
  snapshot jsonb not null,
  action text not null check (action in ('created','submitted','approved','rejected','disputed','superseded','migrated_for_review')),
  actor_id uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (split_id, version, action)
);

create table if not exists public.royalty_import_lines (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  report_id uuid not null references public.royalty_reports(id) on delete cascade,
  row_number integer not null,
  track_title text,
  artist_name text,
  isrc text,
  iswc text,
  external_platform text,
  external_track_id text,
  income_type text,
  rights_category text check (rights_category in ('master','publishing')),
  territory text,
  period_start date,
  period_end date,
  amount numeric(20,6) not null check (amount >= 0),
  currency char(3) not null,
  asset_id uuid references public.assets(id),
  match_status text not null default 'unmatched' check (match_status in ('unmatched','matched','ambiguous','review_required','approved')),
  review_reason text,
  created_at timestamptz not null default now(),
  unique (report_id, row_number)
);

create table if not exists public.royalty_calculation_runs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  report_id uuid references public.royalty_reports(id),
  run_reference text not null unique,
  status text not null default 'review_required' check (status in ('draft','review_required','calculated','approved','cancelled')),
  currency char(3) not null,
  source_total numeric(20,6) not null default 0,
  allocated_total numeric(20,6) not null default 0,
  held_total numeric(20,6) not null default 0,
  created_by uuid references auth.users(id),
  approved_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.royalty_calculation_allocations (
  id uuid primary key default gen_random_uuid(),
  calculation_run_id uuid not null references public.royalty_calculation_runs(id) on delete cascade,
  import_line_id uuid not null references public.royalty_import_lines(id) on delete restrict,
  split_id uuid references public.rights_splits(id) on delete restrict,
  split_version integer,
  rights_category text not null check (rights_category in ('master','publishing')),
  contributor_id uuid not null references public.contributors(id) on delete restrict,
  percentage numeric(7,4) not null check (percentage >= 0 and percentage <= 100),
  amount numeric(20,6) not null check (amount >= 0),
  currency char(3) not null,
  agreement_reference text,
  status text not null default 'calculated' check (status in ('calculated','held','approved','paid','reversed')),
  created_at timestamptz not null default now()
);

alter table public.payment_allocations
  add column if not exists calculation_run_id uuid references public.royalty_calculation_runs(id),
  add column if not exists calculation_allocation_id uuid references public.royalty_calculation_allocations(id),
  add column if not exists payout_reference text;

create table if not exists public.platform_connections (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  platform text not null check (platform in ('spotify','apple_music','deezer','boomplay')),
  connection_status text not null default 'not_connected' check (connection_status in ('not_connected','pending','connected','expired','error','planned')),
  available_data_types text[] not null default '{}',
  last_sync_at timestamptz,
  last_sync_status text,
  last_error text,
  credential_reference text,
  connected_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organisation_id, platform)
);

create table if not exists public.external_catalogue_mappings (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  asset_id uuid not null references public.assets(id) on delete cascade,
  platform text not null check (platform in ('spotify','apple_music','deezer','boomplay')),
  external_entity_type text not null check (external_entity_type in ('artist','album','track')),
  external_id text not null,
  match_status text not null default 'proposed' check (match_status in ('proposed','confirmed','rejected','unlinked')),
  confidence numeric(5,2),
  source_payload jsonb not null default '{}'::jsonb,
  confirmed_by uuid references auth.users(id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organisation_id, platform, external_entity_type, external_id)
);

create table if not exists public.artist_credit_assessments (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations(id) on delete cascade,
  contributor_id uuid not null references public.contributors(id) on delete restrict,
  status text not null check (status in ('pending','completed','requires_review','insufficient_data','failed')),
  assessment_basis text not null default 'preliminary' check (assessment_basis in ('preliminary','validated')),
  score numeric(7,3),
  scale_min numeric(7,3),
  scale_max numeric(7,3),
  risk_category text not null check (risk_category in ('strong','moderate','higher_risk','insufficient_data')),
  data_confidence text not null check (data_confidence in ('high','medium','low')),
  verified_monthly_income numeric(20,6),
  currency char(3) not null default 'NGN',
  income_period_start date,
  income_period_end date,
  income_history_months integer not null default 0,
  verified_obligations numeric(20,6),
  unverified_obligations numeric(20,6),
  income_trend_pct numeric(9,4),
  model_version text not null,
  policy_version text not null,
  data_snapshot jsonb not null default '{}'::jsonb,
  confidence_reasons jsonb not null default '[]'::jsonb,
  assessed_by uuid references auth.users(id),
  assessed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check ((status = 'insufficient_data' and score is null and risk_category = 'insufficient_data') or status <> 'insufficient_data')
);

create table if not exists public.artist_credit_assessment_factors (
  id uuid primary key default gen_random_uuid(),
  assessment_id uuid not null references public.artist_credit_assessments(id) on delete cascade,
  direction text not null check (direction in ('positive','negative','neutral')),
  severity text not null default 'info' check (severity in ('info','low','medium','high')),
  summary text not null,
  metric_name text,
  metric_value jsonb,
  evidence jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_rights_agreements_asset on public.rights_agreements(asset_id, rights_category, effective_from desc);
create index if not exists idx_rights_history_split on public.rights_split_history(split_id, version desc);
create index if not exists idx_royalty_import_report on public.royalty_import_lines(report_id, match_status);
create index if not exists idx_calc_allocations_run on public.royalty_calculation_allocations(calculation_run_id);
create index if not exists idx_platform_connections_org on public.platform_connections(organisation_id, platform);
create index if not exists idx_external_mappings_asset on public.external_catalogue_mappings(asset_id, platform);
create index if not exists idx_credit_assessments_contributor on public.artist_credit_assessments(contributor_id, assessed_at desc);

-- Keep audit records append-only for authenticated clients.
create or replace function public.prevent_reidar_audit_mutation()
returns trigger language plpgsql as $$
begin
  raise exception 'Audit log records are append-only';
end;
$$;
drop trigger if exists prevent_reidar_audit_update on public.audit_logs;
create trigger prevent_reidar_audit_update before update or delete on public.audit_logs
for each row execute procedure public.prevent_reidar_audit_mutation();

-- Tenant-scoped RLS for the new feature tables.
do $$ declare t text; begin
  foreach t in array array['rights_agreements','rights_split_history','royalty_import_lines','royalty_calculation_runs','royalty_calculation_allocations','platform_connections','external_catalogue_mappings','artist_credit_assessments','artist_credit_assessment_factors'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy "Members read rights agreements" on public.rights_agreements for select using (public.is_org_member(organisation_id));
create policy "Rights managers manage agreements" on public.rights_agreements for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager']));
create policy "Members read split history" on public.rights_split_history for select using (public.is_org_member(organisation_id));
create policy "Rights roles append split history" on public.rights_split_history for insert with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager','reviewer']) and actor_id = auth.uid());
create policy "Finance roles read import lines" on public.royalty_import_lines for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer']));
create policy "Finance roles manage import lines" on public.royalty_import_lines for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant']));
create policy "Finance roles read calculation runs" on public.royalty_calculation_runs for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer']));
create policy "Finance roles create calculation runs" on public.royalty_calculation_runs for insert with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant']));
create policy "Finance roles update calculation runs" on public.royalty_calculation_runs for update using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','reviewer'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','reviewer']));
create policy "Finance roles read calculation allocations" on public.royalty_calculation_allocations for select using (exists(select 1 from public.royalty_calculation_runs r where r.id = calculation_run_id and public.has_org_role(r.organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer'])));
create policy "Finance roles create calculation allocations" on public.royalty_calculation_allocations for insert with check (exists(select 1 from public.royalty_calculation_runs r where r.id = calculation_run_id and public.has_org_role(r.organisation_id, array['org_owner','org_admin','finance_manager','accountant'])));
create policy "Members read platform connections" on public.platform_connections for select using (public.is_org_member(organisation_id));
create policy "Admins manage platform connections" on public.platform_connections for all using (public.has_org_role(organisation_id, array['org_owner','org_admin'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin']));
create policy "Members read external mappings" on public.external_catalogue_mappings for select using (public.is_org_member(organisation_id));
create policy "Rights roles manage external mappings" on public.external_catalogue_mappings for all using (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager'])) with check (public.has_org_role(organisation_id, array['org_owner','org_admin','rights_manager']));
create policy "Authorised roles read credit assessments" on public.artist_credit_assessments for select using (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer','rights_manager']));
create policy "Analysts create credit assessments" on public.artist_credit_assessments for insert with check (public.has_org_role(organisation_id, array['org_owner','org_admin','finance_manager','accountant']));
create policy "Authorised roles read credit factors" on public.artist_credit_assessment_factors for select using (exists(select 1 from public.artist_credit_assessments a where a.id = assessment_id and public.has_org_role(a.organisation_id, array['org_owner','org_admin','finance_manager','accountant','reviewer','rights_manager'])));
create policy "Analysts create credit factors" on public.artist_credit_assessment_factors for insert with check (exists(select 1 from public.artist_credit_assessments a where a.id = assessment_id and public.has_org_role(a.organisation_id, array['org_owner','org_admin','finance_manager','accountant'])));

-- No client-side update/delete policy is added for assessments, factors or historical calculations.
-- New runs create new records; corrections must be represented by new versions and audit events.
