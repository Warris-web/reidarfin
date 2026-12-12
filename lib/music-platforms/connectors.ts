import { createPrivateKey, sign as cryptoSign } from 'node:crypto';

export type MusicPlatform = 'spotify' | 'apple_music';
export type CatalogueItem = {
  platform: MusicPlatform;
  externalId: string;
  entityType: 'track';
  title: string;
  artistName: string;
  albumName?: string;
  releaseDate?: string;
  isrc?: string;
  artworkUrl?: string;
  platformUrl?: string;
};

function base64url(value: Buffer | string) {
  return Buffer.from(value).toString('base64url');
}

async function spotifyAccessToken() {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error('Spotify catalogue access is not configured. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET.');
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Spotify token request failed (${response.status}). Check the app credentials and access quota.`);
  const data = await response.json() as { access_token?: string };
  if (!data.access_token) throw new Error('Spotify did not return an access token.');
  return data.access_token;
}

function appleDeveloperToken() {
  const teamId = process.env.APPLE_MUSIC_TEAM_ID;
  const keyId = process.env.APPLE_MUSIC_KEY_ID;
  const rawKey = process.env.APPLE_MUSIC_PRIVATE_KEY;
  if (!teamId || !keyId || !rawKey) throw new Error('Apple Music catalogue access is not configured. Add APPLE_MUSIC_TEAM_ID, APPLE_MUSIC_KEY_ID and APPLE_MUSIC_PRIVATE_KEY.');
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' }));
  const payload = base64url(JSON.stringify({ iss: teamId, iat: now, exp: now + 60 * 60 * 24 * 150 }));
  const signingInput = `${header}.${payload}`;
  const privateKey = createPrivateKey(rawKey.replace(/\\n/g, '\n'));
  const signature = cryptoSign('sha256', Buffer.from(signingInput), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${signingInput}.${base64url(signature)}`;
}

export async function searchSpotifyTracks(query: string): Promise<CatalogueItem[]> {
  const token = await spotifyAccessToken();
  const url = new URL('https://api.spotify.com/v1/search');
  url.searchParams.set('q', query);
  url.searchParams.set('type', 'track');
  url.searchParams.set('limit', '10');
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!response.ok) throw new Error(`Spotify catalogue search failed (${response.status}).`);
  const data = await response.json() as { tracks?: { items?: Array<{ id: string; name: string; artists?: Array<{ name: string }>; album?: { name?: string; release_date?: string; images?: Array<{ url: string }> }; external_ids?: { isrc?: string }; external_urls?: { spotify?: string } }> } };
  return (data.tracks?.items || []).map(track => ({
    platform: 'spotify', externalId: track.id, entityType: 'track', title: track.name,
    artistName: (track.artists || []).map(a => a.name).join(', '), albumName: track.album?.name,
    releaseDate: track.album?.release_date, isrc: track.external_ids?.isrc,
    artworkUrl: track.album?.images?.[0]?.url, platformUrl: track.external_urls?.spotify,
  }));
}

export async function searchAppleMusicTracks(query: string, storefront = 'ng'): Promise<CatalogueItem[]> {
  const token = appleDeveloperToken();
  const url = new URL(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/search`);
  url.searchParams.set('term', query);
  url.searchParams.set('types', 'songs');
  url.searchParams.set('limit', '10');
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!response.ok) throw new Error(`Apple Music catalogue search failed (${response.status}). Check the developer token, key and storefront (${storefront.toUpperCase()}).`);
  const data = await response.json() as { results?: { songs?: { data?: Array<{ id: string; attributes?: { name?: string; artistName?: string; albumName?: string; releaseDate?: string; isrc?: string; artwork?: { url?: string }; url?: string } }> } } };
  return (data.results?.songs?.data || []).map(song => ({
    platform: 'apple_music', externalId: song.id, entityType: 'track', title: song.attributes?.name || 'Untitled',
    artistName: song.attributes?.artistName || 'Unknown artist', albumName: song.attributes?.albumName,
    releaseDate: song.attributes?.releaseDate, isrc: song.attributes?.isrc,
    artworkUrl: song.attributes?.artwork?.url?.replace('{w}', '300').replace('{h}', '300'), platformUrl: song.attributes?.url,
  }));
}

export type ArtistSearchResult = {
  platform: MusicPlatform; externalId: string; name: string; genres?: string[];
  artworkUrl?: string; platformUrl?: string; country?: string;
};
export type SyncedCatalogueRecord = {
  entityType: 'album' | 'track'; externalId: string; title: string; artistName: string;
  albumName?: string; releaseDate?: string; isrc?: string; artworkUrl?: string;
  platformUrl?: string; sourcePayload: Record<string, unknown>;
};

export async function searchSpotifyArtists(query: string): Promise<ArtistSearchResult[]> {
  const token = await spotifyAccessToken();
  const url = new URL('https://api.spotify.com/v1/search');
  url.searchParams.set('q', query); url.searchParams.set('type', 'artist'); url.searchParams.set('limit', '10');
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!response.ok) throw new Error(`Spotify artist search failed (${response.status}).`);
  const data = await response.json() as { artists?: { items?: Array<{id:string;name:string;genres?:string[];images?:Array<{url:string}>;external_urls?:{spotify?:string}}> } };
  return (data.artists?.items || []).map(a => ({ platform:'spotify', externalId:a.id, name:a.name, genres:a.genres, artworkUrl:a.images?.[0]?.url, platformUrl:a.external_urls?.spotify }));
}

export async function searchAppleMusicArtists(query: string, storefront = 'ng'): Promise<ArtistSearchResult[]> {
  const token = appleDeveloperToken();
  const url = new URL(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/search`);
  url.searchParams.set('term', query); url.searchParams.set('types', 'artists'); url.searchParams.set('limit', '10');
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (!response.ok) throw new Error(`Apple Music artist search failed (${response.status}).`);
  const data = await response.json() as { results?: { artists?: { data?: Array<{id:string;attributes?:{name?:string;genreNames?:string[];url?:string;artwork?:{url?:string}}}> } } };
  return (data.results?.artists?.data || []).map(a => ({ platform:'apple_music', externalId:a.id, name:a.attributes?.name || 'Unknown artist', genres:a.attributes?.genreNames, artworkUrl:a.attributes?.artwork?.url?.replace('{w}','300').replace('{h}','300'), platformUrl:a.attributes?.url }));
}

export async function fetchSpotifyArtistCatalogue(artistId: string): Promise<{albums:number;records:SyncedCatalogueRecord[]}> {
  const token = await spotifyAccessToken();
  const headers = { Authorization: `Bearer ${token}` };
  const albumsUrl = new URL(`https://api.spotify.com/v1/artists/${encodeURIComponent(artistId)}/albums`);
  albumsUrl.searchParams.set('include_groups','album,single'); albumsUrl.searchParams.set('limit','50');
  const albumsResponse = await fetch(albumsUrl, {headers,cache:'no-store'});
  if (!albumsResponse.ok) throw new Error(`Spotify artist catalogue request failed (${albumsResponse.status}).`);
  const albumsData = await albumsResponse.json() as {items?:Array<{id:string;name:string;release_date?:string;images?:Array<{url:string}>;external_urls?:{spotify?:string};artists?:Array<{name:string}>}>};
  const albums = albumsData.items || [];
  const records: SyncedCatalogueRecord[] = [];
  for (const album of albums.slice(0, 20)) {
    records.push({entityType:'album',externalId:album.id,title:album.name,artistName:(album.artists||[]).map(a=>a.name).join(', '),releaseDate:album.release_date,artworkUrl:album.images?.[0]?.url,platformUrl:album.external_urls?.spotify,sourcePayload:album as unknown as Record<string,unknown>});
    const tracksUrl = new URL(`https://api.spotify.com/v1/albums/${encodeURIComponent(album.id)}/tracks`);
    tracksUrl.searchParams.set('limit','50');
    const tracksResponse = await fetch(tracksUrl,{headers,cache:'no-store'});
    if (!tracksResponse.ok) continue;
    const tracksData = await tracksResponse.json() as {items?:Array<{id:string;name:string;artists?:Array<{name:string}>;external_urls?:{spotify?:string};external_ids?:{isrc?:string}} >};
    for (const track of tracksData.items || []) records.push({entityType:'track',externalId:track.id,title:track.name,artistName:(track.artists||[]).map(a=>a.name).join(', '),albumName:album.name,releaseDate:album.release_date,isrc:track.external_ids?.isrc,artworkUrl:album.images?.[0]?.url,platformUrl:track.external_urls?.spotify,sourcePayload:track as unknown as Record<string,unknown>});
  }
  return {albums:albums.length,records};
}

export async function fetchAppleMusicArtistCatalogue(artistId: string, storefront = 'ng'): Promise<{albums:number;records:SyncedCatalogueRecord[]}> {
  const token = appleDeveloperToken(); const headers = { Authorization: `Bearer ${token}` };
  const albumsUrl = new URL(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/artists/${encodeURIComponent(artistId)}/albums`);
  albumsUrl.searchParams.set('limit','25');
  const albumsResponse = await fetch(albumsUrl,{headers,cache:'no-store'});
  if (!albumsResponse.ok) throw new Error(`Apple Music artist catalogue request failed (${albumsResponse.status}).`);
  const albumsData = await albumsResponse.json() as {data?:Array<{id:string;attributes?:{name?:string;artistName?:string;releaseDate?:string;url?:string;artwork?:{url?:string}}}>};
  const albums = albumsData.data || []; const records: SyncedCatalogueRecord[] = [];
  for (const album of albums) {
    const attrs = album.attributes || {};
    records.push({entityType:'album',externalId:album.id,title:attrs.name||'Untitled album',artistName:attrs.artistName||'',releaseDate:attrs.releaseDate,artworkUrl:attrs.artwork?.url?.replace('{w}','300').replace('{h}','300'),platformUrl:attrs.url,sourcePayload:album as unknown as Record<string,unknown>});
    const tracksUrl = new URL(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/albums/${encodeURIComponent(album.id)}/tracks`);
    tracksUrl.searchParams.set('limit','100');
    const tracksResponse = await fetch(tracksUrl,{headers,cache:'no-store'}); if (!tracksResponse.ok) continue;
    const tracksData = await tracksResponse.json() as {data?:Array<{id:string;attributes?:{name?:string;artistName?:string;albumName?:string;releaseDate?:string;isrc?:string;url?:string;artwork?:{url?:string}}}>};
    for (const track of tracksData.data || []) { const a=track.attributes||{}; records.push({entityType:'track',externalId:track.id,title:a.name||'Untitled track',artistName:a.artistName||attrs.artistName||'',albumName:a.albumName||attrs.name,releaseDate:a.releaseDate||attrs.releaseDate,isrc:a.isrc,artworkUrl:a.artwork?.url?.replace('{w}','300').replace('{h}','300')||attrs.artwork?.url?.replace('{w}','300').replace('{h}','300'),platformUrl:a.url,sourcePayload:track as unknown as Record<string,unknown>}); }
  }
  return {albums:albums.length,records};
}
