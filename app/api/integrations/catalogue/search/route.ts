import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { searchAppleMusicTracks, searchSpotifyTracks } from '@/lib/music-platforms/connectors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const platform = request.nextUrl.searchParams.get('platform');
  const query = (request.nextUrl.searchParams.get('q') || '').trim();
  const organisationId = request.nextUrl.searchParams.get('organisationId') || '';
  const storefront = (request.nextUrl.searchParams.get('storefront') || 'ng').toLowerCase();
  if (!['spotify', 'apple_music'].includes(platform || '') || query.length < 2 || query.length > 120) {
    return NextResponse.json({ error: 'Choose Spotify or Apple Music and enter at least two search characters.' }, { status: 400 });
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(organisationId)) {
    return NextResponse.json({ error: 'A valid workspace is required.' }, { status: 400 });
  }
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Sign in to search music catalogues.' }, { status: 401 });
    const { data: membership } = await supabase.from('organisation_members').select('role').eq('organisation_id', organisationId).eq('user_id', user.id).eq('status', 'active').maybeSingle();
    if (!membership || !['org_owner', 'org_admin', 'rights_manager'].includes(membership.role)) {
      return NextResponse.json({ error: 'Your workspace role cannot search or map catalogue records.' }, { status: 403 });
    }
    const results = platform === 'spotify'
      ? await searchSpotifyTracks(query)
      : await searchAppleMusicTracks(query, /^[a-z]{2}$/.test(storefront) ? storefront : 'ng');
    return NextResponse.json({ platform, results, source: 'live_catalogue_api', retrievedAt: new Date().toISOString() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Catalogue search failed.';
    console.error('[REIDAR CATALOGUE SEARCH]', message);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
