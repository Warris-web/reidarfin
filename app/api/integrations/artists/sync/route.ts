import {NextRequest,NextResponse} from 'next/server';
import {createClient} from '@/lib/supabase/server';
import {createCatalogueSyncRun,completeCatalogueSync,failCatalogueSync} from '@/app/integrations/actions';
import {fetchAppleMusicArtistCatalogue,fetchSpotifyArtistCatalogue} from '@/lib/music-platforms/connectors';
export const runtime='nodejs'; export const dynamic='force-dynamic';
export async function POST(request:NextRequest){
 let body:{organisationId?:string;profileId?:string;storefront?:string};try{body=await request.json();}catch{return NextResponse.json({error:'Invalid request body.'},{status:400});}
 const organisationId=body.organisationId||'';const profileId=body.profileId||'';if(!/^[0-9a-f-]{36}$/i.test(organisationId)||!/^[0-9a-f-]{36}$/i.test(profileId))return NextResponse.json({error:'A valid workspace and linked artist profile are required.'},{status:400});
 const supabase=await createClient();const {data:{user}}=await supabase.auth.getUser();if(!user)return NextResponse.json({error:'Sign in to synchronise catalogues.'},{status:401});
 const {data:member}=await supabase.from('organisation_members').select('role').eq('organisation_id',organisationId).eq('user_id',user.id).eq('status','active').maybeSingle();if(!member||!['org_owner','org_admin','rights_manager'].includes(member.role))return NextResponse.json({error:'Your workspace role cannot synchronise catalogues.'},{status:403});
 const {data:profile}=await supabase.from('artist_platform_profiles').select('platform,external_artist_id').eq('id',profileId).eq('organisation_id',organisationId).eq('link_status','confirmed').maybeSingle();if(!profile)return NextResponse.json({error:'Linked artist profile not found.'},{status:404});
 const platform=profile.platform as 'spotify'|'apple_music';const started=await createCatalogueSyncRun(organisationId,profileId,platform);if(!started.ok)return NextResponse.json({error:started.error},{status:400});
 try{const result=platform==='spotify'?await fetchSpotifyArtistCatalogue(profile.external_artist_id):await fetchAppleMusicArtistCatalogue(profile.external_artist_id,(body.storefront||'ng').toLowerCase());const saved=await completeCatalogueSync({organisationId,profileId,runId:started.runId,platform,albums:result.albums,records:result.records});if(!saved.ok)throw new Error(saved.error);return NextResponse.json({ok:true,albums:result.albums,tracks:saved.tracks,saved:saved.saved});}catch(e){const message=e instanceof Error?e.message:'Catalogue synchronisation failed.';await failCatalogueSync(organisationId,started.runId,message);return NextResponse.json({error:message,runId:started.runId},{status:502});}
}
