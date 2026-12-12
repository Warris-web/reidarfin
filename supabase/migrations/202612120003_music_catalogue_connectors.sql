-- REIDAR live public catalogue connector support.
-- Run after 202612120001_submission_features.sql and 202612120002_persist_royalty_workflow.sql.

alter table public.external_catalogue_mappings
  add column if not exists match_method text not null default 'manual_review'
    check (match_method in ('isrc','upc','title_artist','suggested','manual_review'));

create index if not exists idx_external_mappings_status
  on public.external_catalogue_mappings(organisation_id, match_status, created_at desc);

-- A search result is only a proposal. It must be confirmed by an authorised human.
-- Historical mappings are retained; rejected or superseded mappings are not deleted.
