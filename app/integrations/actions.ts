'use server';

import { createClient } from '@/lib/supabase/server';

const allowedRoles = ['org_owner', 'org_admin', 'rights_manager'];
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authorisedWorkspace(organisationId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Your session has expired. Sign in again.');
  const { data: membership } = await supabase.from('organisation_members').select('role').eq('organisation_id', organisationId).eq('user_id', user.id).eq('status', 'active').maybeSingle();
  if (!membership || !allowedRoles.includes(membership.role)) throw new Error('You do not have permission to manage catalogue mappings.');
  return { supabase, user };
}

export async function getIntegrationWorkspace(organisationId: string) {
  if (!uuidPattern.test(organisationId)) return { ok: false as const, error: 'A valid workspace is required.', assets: [], mappings: [] };
  try {
    const { supabase } = await authorisedWorkspace(organisationId);
    const [{ data: assets, error: assetError }, { data: mappings, error: mappingError }] = await Promise.all([
      supabase.from('assets').select('id,title,artist_name,isrc').eq('organisation_id', organisationId).order('title').limit(500),
      supabase.from('external_catalogue_mappings').select('id,asset_id,platform,external_entity_type,external_id,match_status,confidence,source_payload,created_at').eq('organisation_id', organisationId).order('created_at', { ascending: false }).limit(100),
    ]);
    if (assetError) throw assetError;
    if (mappingError) throw mappingError;
    return { ok: true as const, assets: assets || [], mappings: mappings || [] };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'Unable to load catalogue mappings.', assets: [], mappings: [] };
  }
}

export async function proposeExternalMapping(input: {
  organisationId: string; assetId: string; platform: 'spotify' | 'apple_music'; externalId: string;
  title: string; artistName: string; albumName?: string; releaseDate?: string; isrc?: string; platformUrl?: string; artworkUrl?: string;
}) {
  if (!uuidPattern.test(input.organisationId) || !uuidPattern.test(input.assetId) || !input.externalId?.trim()) return { ok: false as const, error: 'Select a catalogue asset and a valid external track.' };
  try {
    const { supabase, user } = await authorisedWorkspace(input.organisationId);
    const { data: asset, error: assetError } = await supabase.from('assets').select('id,title,artist_name,isrc').eq('id', input.assetId).eq('organisation_id', input.organisationId).maybeSingle();
    if (assetError || !asset) throw new Error('The selected catalogue asset was not found in this workspace.');
    const sameIsrc = Boolean(asset.isrc && input.isrc && asset.isrc.toUpperCase() === input.isrc.toUpperCase());
    const sameText = asset.title.trim().toLowerCase() === input.title.trim().toLowerCase() && (asset.artist_name || '').trim().toLowerCase() === input.artistName.trim().toLowerCase();
    const confidence = sameIsrc ? 100 : sameText ? 85 : 55;
    const { data, error } = await supabase.from('external_catalogue_mappings').insert({
      organisation_id: input.organisationId, asset_id: input.assetId, platform: input.platform,
      external_entity_type: 'track', external_id: input.externalId, match_status: 'proposed', confidence,
      match_method: sameIsrc ? 'isrc' : sameText ? 'title_artist' : 'manual_review',
      source_payload: { title: input.title, artistName: input.artistName, albumName: input.albumName || null, releaseDate: input.releaseDate || null, isrc: input.isrc || null, platformUrl: input.platformUrl || null, artworkUrl: input.artworkUrl || null },
    }).select('id').single();
    if (error) {
      if (error.code === '23505') throw new Error('This external track ID is already mapped in the workspace. Review the existing mapping instead of creating a duplicate.');
      throw error;
    }
    await supabase.from('audit_logs').insert({ organisation_id: input.organisationId, actor_id: user.id, action: 'external_catalogue_mapping_proposed', entity_type: 'external_catalogue_mapping', entity_id: data.id, details: { platform: input.platform, external_id: input.externalId, asset_id: input.assetId, confidence } });
    return { ok: true as const, id: data.id, confidence };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'Unable to propose this mapping.' };
  }
}

export async function confirmExternalMapping(organisationId: string, mappingId: string) {
  if (!uuidPattern.test(organisationId) || !uuidPattern.test(mappingId)) return { ok: false as const, error: 'Invalid mapping reference.' };
  try {
    const { supabase, user } = await authorisedWorkspace(organisationId);
    const { data: mapping, error: readError } = await supabase.from('external_catalogue_mappings').select('id,asset_id,platform,external_id,match_status').eq('id', mappingId).eq('organisation_id', organisationId).maybeSingle();
    if (readError || !mapping) throw new Error('Mapping not found.');
    if (mapping.match_status === 'confirmed') return { ok: true as const };
    const { error } = await supabase.from('external_catalogue_mappings').update({ match_status: 'confirmed', confirmed_by: user.id, confirmed_at: new Date().toISOString() }).eq('id', mappingId).eq('organisation_id', organisationId).eq('match_status', 'proposed');
    if (error) throw error;
    await supabase.from('audit_logs').insert({ organisation_id: organisationId, actor_id: user.id, action: 'external_catalogue_mapping_confirmed', entity_type: 'external_catalogue_mapping', entity_id: mappingId, details: { platform: mapping.platform, external_id: mapping.external_id, asset_id: mapping.asset_id } });
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : 'Unable to confirm this mapping.' };
  }
}

export async function getArtistPlatformProfiles(organisationId: string) {
  if (!uuidPattern.test(organisationId)) return {ok:false as const,error:'A valid workspace is required.',profiles:[],runs:[],items:[],contributors:[]};
  try {
    const {supabase}=await authorisedWorkspace(organisationId);
    const [{data:profiles,error:pErr},{data:runs,error:rErr},{data:items,error:iErr},{data:contributors,error:cErr}]=await Promise.all([
      supabase.from('artist_platform_profiles').select('id,artist_name,platform,external_artist_id,external_url,artwork_url,link_status,last_synced_at,created_at').eq('organisation_id',organisationId).order('created_at',{ascending:false}),
      supabase.from('catalogue_sync_runs').select('id,artist_profile_id,platform,status,albums_seen,tracks_seen,tracks_saved,error_message,started_at,completed_at').eq('organisation_id',organisationId).order('started_at',{ascending:false}).limit(12),
      supabase.from('imported_catalogue_items').select('id,artist_profile_id,platform,entity_type,external_id,title,artist_name,album_name,release_date,isrc,artwork_url,platform_url,last_seen_at').eq('organisation_id',organisationId).order('last_seen_at',{ascending:false}).limit(150),
      supabase.from('contributors').select('id,display_name,contributor_type').eq('organisation_id',organisationId).eq('contributor_type','artist').order('display_name').limit(200),
    ]);
    if(pErr) throw pErr; if(rErr) throw rErr; if(iErr) throw iErr; if(cErr) throw cErr;
    return {ok:true as const,profiles:profiles||[],runs:runs||[],items:items||[],contributors:contributors||[]};
  } catch(error) {return {ok:false as const,error:error instanceof Error?error.message:'Unable to load linked artist profiles.',profiles:[],runs:[],items:[],contributors:[]};}
}

export async function linkArtistPlatformProfile(input:{organisationId:string;artistName:string;platform:'spotify'|'apple_music';externalArtistId:string;contributorId?:string;externalUrl?:string;artworkUrl?:string;sourcePayload?:Record<string,unknown>}) {
  if(!uuidPattern.test(input.organisationId)||!input.artistName.trim()||!input.externalArtistId.trim()) return {ok:false as const,error:'Choose a valid artist profile.'};
  try {
    const {supabase,user}=await authorisedWorkspace(input.organisationId);
    const {data,error}=await supabase.from('artist_platform_profiles').upsert({organisation_id:input.organisationId,contributor_id:input.contributorId||null,artist_name:input.artistName.trim(),platform:input.platform,external_artist_id:input.externalArtistId.trim(),external_url:input.externalUrl||null,artwork_url:input.artworkUrl||null,source_payload:input.sourcePayload||{},link_status:'confirmed',linked_by:user.id,linked_at:new Date().toISOString()},{onConflict:'organisation_id,platform,external_artist_id'}).select('id').single();
    if(error) throw error;
    await supabase.from('audit_logs').insert({organisation_id:input.organisationId,actor_id:user.id,action:'artist_platform_profile_linked',entity_type:'artist_platform_profile',entity_id:data.id,details:{platform:input.platform,external_artist_id:input.externalArtistId,artist_name:input.artistName}});
    return {ok:true as const,id:data.id};
  } catch(error) {return {ok:false as const,error:error instanceof Error?error.message:'Unable to link artist profile.'};}
}

export async function createCatalogueSyncRun(organisationId:string,profileId:string,platform:'spotify'|'apple_music') {
  if(!uuidPattern.test(organisationId)||!uuidPattern.test(profileId)) return {ok:false as const,error:'Invalid artist profile.'};
  try {
    const {supabase,user}=await authorisedWorkspace(organisationId);
    const {data:profile,error:profileError}=await supabase.from('artist_platform_profiles').select('id,platform,external_artist_id').eq('id',profileId).eq('organisation_id',organisationId).eq('link_status','confirmed').maybeSingle();
    if(profileError||!profile||profile.platform!==platform) throw new Error('The linked artist profile is unavailable.');
    const {data,error}=await supabase.from('catalogue_sync_runs').insert({organisation_id:organisationId,artist_profile_id:profileId,platform,status:'running',started_by:user.id}).select('id').single();
    if(error) throw error;
    return {ok:true as const,runId:data.id,externalArtistId:profile.external_artist_id};
  } catch(error) {return {ok:false as const,error:error instanceof Error?error.message:'Unable to start catalogue sync.'};}
}

export async function completeCatalogueSync(input:{organisationId:string;profileId:string;runId:string;platform:'spotify'|'apple_music';albums:number;records:Array<{entityType:'album'|'track';externalId:string;title:string;artistName:string;albumName?:string;releaseDate?:string;isrc?:string;artworkUrl?:string;platformUrl?:string;sourcePayload:Record<string,unknown>}>}) {
  if(!uuidPattern.test(input.organisationId)||!uuidPattern.test(input.profileId)||!uuidPattern.test(input.runId)||input.records.length>1200) return {ok:false as const,error:'Invalid or oversized catalogue sync payload.'};
  try {
    const {supabase,user}=await authorisedWorkspace(input.organisationId);
    const {data:run,error:runError}=await supabase.from('catalogue_sync_runs').select('id,status').eq('id',input.runId).eq('organisation_id',input.organisationId).eq('artist_profile_id',input.profileId).maybeSingle();
    if(runError||!run||run.status!=='running') throw new Error('This catalogue sync run is no longer active.');
    const rows=input.records.map(record=>({organisation_id:input.organisationId,artist_profile_id:input.profileId,sync_run_id:input.runId,platform:input.platform,entity_type:record.entityType,external_id:record.externalId,title:record.title,artist_name:record.artistName,album_name:record.albumName||null,release_date:record.releaseDate||null,isrc:record.isrc||null,artwork_url:record.artworkUrl||null,platform_url:record.platformUrl||null,source_payload:record.sourcePayload||{},last_seen_at:new Date().toISOString()}));
    let saved=0;
    for(let i=0;i<rows.length;i+=100){const {data,error}=await supabase.from('imported_catalogue_items').upsert(rows.slice(i,i+100),{onConflict:'organisation_id,platform,entity_type,external_id',ignoreDuplicates:false}).select('id');if(error) throw error;saved+=data?.length||0;}
    const trackCount=input.records.filter(r=>r.entityType==='track').length;
    const {error:finishError}=await supabase.from('catalogue_sync_runs').update({status:'completed',albums_seen:input.albums,tracks_seen:trackCount,tracks_saved:saved,completed_at:new Date().toISOString()}).eq('id',input.runId).eq('organisation_id',input.organisationId);
    if(finishError) throw finishError;
    await supabase.from('artist_platform_profiles').update({last_synced_at:new Date().toISOString()}).eq('id',input.profileId).eq('organisation_id',input.organisationId);
    await supabase.from('audit_logs').insert({organisation_id:input.organisationId,actor_id:user.id,action:'artist_catalogue_synchronised',entity_type:'catalogue_sync_run',entity_id:input.runId,details:{platform:input.platform,albums:input.albums,tracks:trackCount,records:saved}});
    return {ok:true as const,saved,tracks:trackCount};
  } catch(error) {return {ok:false as const,error:error instanceof Error?error.message:'Unable to save synchronised catalogue.'};}
}

export async function failCatalogueSync(organisationId:string,runId:string,message:string) {
  if(!uuidPattern.test(organisationId)||!uuidPattern.test(runId)) return {ok:false as const};
  try {const {supabase}=await authorisedWorkspace(organisationId);await supabase.from('catalogue_sync_runs').update({status:'failed',error_message:message.slice(0,500),completed_at:new Date().toISOString()}).eq('id',runId).eq('organisation_id',organisationId).eq('status','running');return {ok:true as const};}catch{return {ok:false as const};}
}
