-- Persist a single royalty line and calculate its contributor allocations atomically.
-- The function runs with caller permissions (SECURITY INVOKER) and relies on RLS.
create or replace function public.process_reidar_royalty_line(
  p_organisation_id uuid,
  p_asset_id uuid,
  p_source_name text,
  p_track_title text,
  p_artist_name text,
  p_isrc text,
  p_rights_category text,
  p_territory text,
  p_period_start date,
  p_period_end date,
  p_amount numeric,
  p_currency text
) returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_report_id uuid;
  v_line_id uuid;
  v_run_id uuid;
  v_split_id uuid;
  v_split_version integer;
  v_total numeric(12,4);
  v_count integer;
  v_run_ref text;
  v_status text := 'review_required';
  v_reason text := 'No approved, complete rights schedule was found for this period and rights category.';
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if not public.has_org_role(p_organisation_id, array['org_owner','org_admin','finance_manager','accountant']) then
    raise exception 'You do not have permission to process royalty reports';
  end if;
  if p_rights_category not in ('master','publishing') then raise exception 'Rights category must be master or publishing'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Royalty amount must be greater than zero'; end if;
  if p_currency !~ '^[A-Z]{3}$' then raise exception 'Currency must be a three-letter uppercase code'; end if;
  if p_period_start is null or p_period_end is null or p_period_start > p_period_end then raise exception 'Invalid reporting period'; end if;
  if not exists (select 1 from public.assets a where a.id=p_asset_id and a.organisation_id=p_organisation_id) then
    raise exception 'Catalogue asset not found in this organisation';
  end if;

  insert into public.royalty_reports(organisation_id,source_name,reporting_period_start,reporting_period_end,currency,status,uploaded_by)
  values(p_organisation_id,coalesce(nullif(trim(p_source_name),''),'Manual royalty entry'),p_period_start,p_period_end,p_currency,'review_required',v_user)
  returning id into v_report_id;

  insert into public.royalty_import_lines(organisation_id,report_id,row_number,track_title,artist_name,isrc,rights_category,territory,period_start,period_end,amount,currency,asset_id,match_status)
  values(p_organisation_id,v_report_id,1,p_track_title,p_artist_name,p_isrc,p_rights_category,coalesce(nullif(trim(p_territory),''),'Worldwide'),p_period_start,p_period_end,p_amount,p_currency,p_asset_id,'matched')
  returning id into v_line_id;

  select s.id,s.version into v_split_id,v_split_version
  from public.rights_splits s
  where s.organisation_id=p_organisation_id and s.asset_id=p_asset_id
    and s.rights_category=p_rights_category and s.status='approved'
    and s.dispute_status='clear' and s.effective_from <= p_period_end
  order by s.effective_from desc,s.version desc limit 1;

  if v_split_id is not null then
    select coalesce(sum(l.percentage),0),count(*) into v_total,v_count
    from public.rights_split_lines l where l.split_id=v_split_id;
    if v_count > 0 and abs(v_total-100.0) < 0.0001 then
      v_status := 'calculated'; v_reason := null;
    else
      v_reason := 'Approved rights schedule does not total exactly 100%; allocation held for review.';
    end if;
  end if;

  v_run_ref := 'REI-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  insert into public.royalty_calculation_runs(organisation_id,report_id,run_reference,status,currency,source_total,allocated_total,held_total,created_by)
  values(p_organisation_id,v_report_id,v_run_ref,v_status,p_currency,p_amount,case when v_status='calculated' then p_amount else 0 end,case when v_status='calculated' then 0 else p_amount end,v_user)
  returning id into v_run_id;

  if v_status='calculated' then
    with ordered_lines as (
      select l.contributor_id,l.percentage,rs.agreement_reference,
        row_number() over (order by l.created_at,l.id) as rn,
        count(*) over () as line_count,
        sum(round(p_amount*l.percentage/100.0,2)) over (
          order by l.created_at,l.id rows between unbounded preceding and 1 preceding
        ) as prior_amount
      from public.rights_split_lines l
      left join public.rights_splits rs on rs.id=l.split_id
      where l.split_id=v_split_id
    )
    insert into public.royalty_calculation_allocations(calculation_run_id,import_line_id,split_id,split_version,rights_category,contributor_id,percentage,amount,currency,agreement_reference,status)
    select v_run_id,v_line_id,v_split_id,v_split_version,p_rights_category,contributor_id,percentage,
      case when rn=line_count then round(p_amount,2)-coalesce(prior_amount,0)
           else round(p_amount*percentage/100.0,2) end,
      p_currency,agreement_reference,'calculated'
    from ordered_lines;
  else
    update public.royalty_import_lines set match_status='review_required',review_reason=v_reason where id=v_line_id;
  end if;

  insert into public.audit_logs(organisation_id,actor_id,action,entity_type,entity_id,details)
  values(p_organisation_id,v_user,'royalty.calculation.created','royalty_calculation_run',v_run_id,
    jsonb_build_object('report_id',v_report_id,'asset_id',p_asset_id,'rights_category',p_rights_category,'source_amount',p_amount,'currency',p_currency,'status',v_status,'held_reason',v_reason,'split_id',v_split_id,'split_version',v_split_version));

  return jsonb_build_object('report_id',v_report_id,'import_line_id',v_line_id,'calculation_run_id',v_run_id,'run_reference',v_run_ref,'status',v_status,'source_total',p_amount,'allocated_total',case when v_status='calculated' then p_amount else 0 end,'held_total',case when v_status='calculated' then 0 else p_amount end,'message',coalesce(v_reason,'Royalty allocations calculated and saved.'));
end;
$$;

revoke all on function public.process_reidar_royalty_line(uuid,uuid,text,text,text,text,text,text,date,date,numeric,text) from public;
grant execute on function public.process_reidar_royalty_line(uuid,uuid,text,text,text,text,text,text,date,date,numeric,text) to authenticated;
