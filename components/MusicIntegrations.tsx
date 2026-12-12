'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, Music2, RefreshCw, Search, ShieldCheck } from 'lucide-react';
import { confirmExternalMapping, getIntegrationWorkspace, proposeExternalMapping, getArtistPlatformProfiles, linkArtistPlatformProfile } from '@/app/integrations/actions';

type Props = { organisationId: string; isDemo?: boolean };
type Asset = { id: string; title: string; artist_name: string | null; isrc: string | null };
type Mapping = { id: string; asset_id: string; platform: string; external_entity_type: string; external_id: string; match_status: string; confidence: number | null; source_payload: Record<string, unknown> };
type ArtistResult = { platform: 'spotify' | 'apple_music'; externalId: string; name: string; genres?: string[]; artworkUrl?: string; platformUrl?: string };
type ArtistProfile = { id:string; artist_name:string; platform:string; external_artist_id:string; external_url:string|null; artwork_url:string|null; link_status:string; last_synced_at:string|null };
type LocalArtist = {id:string;display_name:string;contributor_type:string};
type ImportedItem = { id:string; artist_profile_id:string; platform:string; entity_type:string; external_id:string; title:string; artist_name:string|null; album_name:string|null; release_date:string|null; isrc:string|null; artwork_url:string|null; platform_url:string|null };
type Result = { platform: 'spotify' | 'apple_music'; externalId: string; entityType: 'track'; title: string; artistName: string; albumName?: string; releaseDate?: string; isrc?: string; artworkUrl?: string; platformUrl?: string };

const providers = [
  { id: 'spotify', name: 'Spotify', method: 'Server-to-server app credentials', note: 'Public artist, album and track catalogue search', priority: 'P0' },
  { id: 'apple_music', name: 'Apple Music', method: 'Apple Developer signed token', note: 'Public catalogue search by storefront', priority: 'P0' },
  { id: 'deezer', name: 'Deezer', method: 'API access to be validated', note: 'Connector planned after access review', priority: 'P1' },
  { id: 'boomplay', name: 'Boomplay', method: 'Partner access / report import', note: 'Partnership-dependent catalogue access', priority: 'P1' },
] as const;

export default function MusicIntegrations({ organisationId, isDemo = false }: Props) {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [mappings, setMappings] = useState<Mapping[]>([]);
  const [platform, setPlatform] = useState<'spotify' | 'apple_music'>('spotify');
  const [query, setQuery] = useState('');
  const [storefront, setStorefront] = useState('ng');
  const [results, setResults] = useState<Result[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [configured, setConfigured] = useState<string[]>([]);
  const [selectedAssets, setSelectedAssets] = useState<Record<string, string>>({});
  const [artistQuery,setArtistQuery]=useState('');
  const [artistPlatform,setArtistPlatform]=useState<'spotify'|'apple_music'>('spotify');
  const [artistResults,setArtistResults]=useState<ArtistResult[]>([]);
  const [artistProfiles,setArtistProfiles]=useState<ArtistProfile[]>([]);
  const [localArtists,setLocalArtists]=useState<LocalArtist[]>([]);
  const [selectedContributor,setSelectedContributor]=useState('');
  const [catalogueItems,setCatalogueItems]=useState<ImportedItem[]>([]);
  const [syncingProfile,setSyncingProfile]=useState('');
  const [artistBusy,setArtistBusy]=useState(false);

  const assetById = useMemo(() => new Map(assets.map(asset => [asset.id, asset])), [assets]);
  const refresh = async () => {
    if (isDemo || !organisationId) { setLoading(false); return; }
    const [data,artistData] = await Promise.all([getIntegrationWorkspace(organisationId),getArtistPlatformProfiles(organisationId)]);
    if (data.ok) { setAssets(data.assets as Asset[]); setMappings(data.mappings as Mapping[]); }
    else setError(data.error || 'Unable to load the integration workspace.');
    if(artistData.ok){setArtistProfiles(artistData.profiles as ArtistProfile[]);setCatalogueItems(artistData.items as ImportedItem[]);setLocalArtists(artistData.contributors as LocalArtist[]);}
    setLoading(false);
  };
  useEffect(() => { void refresh(); }, [organisationId, isDemo]);

  async function searchArtists(event:FormEvent){
    event.preventDefault(); if(isDemo){setError('Artist profile linking is disabled in demo mode.');return;} if(artistQuery.trim().length<2){setError('Enter at least two characters to search for an artist.');return;}
    setArtistBusy(true);setError('');setNotice('');setArtistResults([]);
    try{const params=new URLSearchParams({platform:artistPlatform,q:artistQuery.trim(),organisationId,storefront});const response=await fetch(`/api/integrations/artists/search?${params}`,{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error||'Artist search failed.');setArtistResults(data.results||[]);if(!data.results?.length)setNotice('No artist profiles were found.');}
    catch(err){setError(err instanceof Error?err.message:'Artist search failed.');}finally{setArtistBusy(false);}
  }
  async function linkArtist(artist:ArtistResult){
    setArtistBusy(true);setError('');const response=await linkArtistPlatformProfile({organisationId,artistName:artist.name,platform:artist.platform,externalArtistId:artist.externalId,contributorId:selectedContributor||undefined,externalUrl:artist.platformUrl,artworkUrl:artist.artworkUrl,sourcePayload:{genres:artist.genres||[]}});
    if(!response.ok)setError(response.error||'Unable to link artist profile.');else{setNotice(`${artist.name} profile linked. You can now synchronise its catalogue.`);setArtistResults([]);setSelectedContributor('');await refresh();}setArtistBusy(false);
  }
  async function syncArtist(profile:ArtistProfile){
    setSyncingProfile(profile.id);setError('');setNotice('');
    try{const response=await fetch('/api/integrations/artists/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({organisationId,profileId:profile.id,storefront})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Catalogue sync failed.');setNotice(`Synchronisation complete: ${data.tracks} tracks and ${data.albums} albums processed.`);await refresh();}
    catch(err){setError(err instanceof Error?err.message:'Catalogue sync failed.');}finally{setSyncingProfile('');}
  }

  async function searchCatalogue(event: FormEvent) {
    event.preventDefault();
    if (isDemo) { setError('Live catalogue search is disabled in demo mode. Sign in with a real workspace account.'); return; }
    if (query.trim().length < 2) { setError('Enter at least two characters to search.'); return; }
    setBusy(true); setError(''); setNotice(''); setResults([]);
    try {
      const params = new URLSearchParams({ platform, q: query.trim(), organisationId, storefront });
      const response = await fetch(`/api/integrations/catalogue/search?${params.toString()}`, { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Catalogue search failed.');
      setResults(data.results || []);
      setConfigured(current => current.includes(platform) ? current : [...current, platform]);
      if (!data.results?.length) setNotice('No matching tracks were returned by this catalogue.');
      else setNotice(`${data.results.length} live catalogue result(s) returned. No records have been imported yet.`);
    } catch (err) { setError(err instanceof Error ? err.message : 'Catalogue search failed.'); }
    finally { setBusy(false); }
  }

  async function propose(result: Result) {
    const assetId = selectedAssets[result.externalId];
    if (!assetId) { setError('Select the REIDAR catalogue asset to associate with this track.'); return; }
    setBusy(true); setError(''); setNotice('');
    const response = await proposeExternalMapping({ organisationId, assetId, platform: result.platform, externalId: result.externalId, title: result.title, artistName: result.artistName, albumName: result.albumName, releaseDate: result.releaseDate, isrc: result.isrc, platformUrl: result.platformUrl, artworkUrl: result.artworkUrl });
    if (!response.ok) setError(response.error || 'Unable to save the proposed mapping.');
    else { setNotice(`Mapping proposed for review (${response.confidence}% matching confidence).`); await refresh(); }
    setBusy(false);
  }

  async function confirm(mappingId: string) {
    setBusy(true); setError('');
    const response = await confirmExternalMapping(organisationId, mappingId);
    if (!response.ok) setError(response.error || 'Unable to confirm this mapping.');
    else { setNotice('External catalogue mapping confirmed and recorded in the audit trail.'); await refresh(); }
    setBusy(false);
  }

  return <div className="feature-stack">
    <section className="panel">
      <div className="row"><div><div className="panel-title">Artist profile linking</div><div className="panel-note">Find an artist on Spotify or Apple Music and link the exact external artist profile to this REIDAR workspace.</div></div><span className="pill">Artist identity</span></div>
      <form onSubmit={searchArtists} className="grid2" style={{alignItems:'end',marginTop:16}}>
        <div><label className="metric-label">PLATFORM</label><select className="input" value={artistPlatform} onChange={e=>setArtistPlatform(e.target.value as 'spotify'|'apple_music')}><option value="spotify">Spotify</option><option value="apple_music">Apple Music</option></select></div>
        <div><label className="metric-label">ARTIST NAME</label><input className="input" value={artistQuery} onChange={e=>setArtistQuery(e.target.value)} placeholder="Search artist name"/></div>
        <div><label className="metric-label">LINK TO REIDAR ARTIST (OPTIONAL)</label><select className="input" value={selectedContributor} onChange={e=>setSelectedContributor(e.target.value)}><option value="">Link external profile only</option>{localArtists.map(artist=><option key={artist.id} value={artist.id}>{artist.display_name}</option>)}</select></div>
        <button className="btn primary" type="submit" disabled={artistBusy||isDemo}><Search size={14}/>{artistBusy?'Searching…':'Find artist profiles'}</button>
      </form>
      {artistResults.length>0?<div className="table-wrap" style={{marginTop:16}}><table><thead><tr><th>ARTIST PROFILE</th><th>GENRES</th><th>PLATFORM ID</th><th></th></tr></thead><tbody>{artistResults.map(artist=><tr key={`${artist.platform}:${artist.externalId}`}><td><div style={{display:'flex',alignItems:'center',gap:10}}>{artist.artworkUrl?<img src={artist.artworkUrl} alt="" width="40" height="40" style={{borderRadius:'50%',objectFit:'cover'}}/>:null}<div><b>{artist.name}</b><div className="panel-note">{artist.platform==='spotify'?'Spotify':'Apple Music'}</div></div></div></td><td>{artist.genres?.slice(0,3).join(', ')||'Not supplied'}</td><td><code>{artist.externalId}</code></td><td><button className="btn" disabled={artistBusy} onClick={()=>void linkArtist(artist)}>Link profile</button></td></tr>)}</tbody></table></div>:null}
      <div className="panel-note" style={{marginTop:12}}>Linking records the external artist ID. It does not grant access to Spotify for Artists or Apple Music for Artists analytics, royalty statements or payout data.</div>
    </section>
    <section className="panel">
      <div className="row"><div><div className="panel-title">Linked artist profiles</div><div className="panel-note">Synchronise public catalogue metadata for confirmed artist profiles. Existing REIDAR assets and rights records are not overwritten.</div></div><button className="btn" disabled={loading||artistBusy} onClick={()=>{setLoading(true);void refresh();}}><RefreshCw size={13}/> Refresh</button></div>
      {artistProfiles.length===0?<p className="panel-note" style={{marginTop:14}}>No artist profiles linked yet. Search above to add one.</p>:<div className="table-wrap" style={{marginTop:14}}><table><thead><tr><th>ARTIST</th><th>PLATFORM</th><th>EXTERNAL PROFILE</th><th>LAST SYNC</th><th></th></tr></thead><tbody>{artistProfiles.map(profile=><tr key={profile.id}><td><div style={{display:'flex',alignItems:'center',gap:9}}>{profile.artwork_url?<img src={profile.artwork_url} alt="" width="34" height="34" style={{borderRadius:'50%',objectFit:'cover'}}/>:null}<b>{profile.artist_name}</b></div></td><td>{profile.platform==='apple_music'?'Apple Music':'Spotify'}</td><td><code>{profile.external_artist_id}</code></td><td>{profile.last_synced_at?new Date(profile.last_synced_at).toLocaleString():'Never'}</td><td><button className="btn primary" disabled={!!syncingProfile||isDemo} onClick={()=>void syncArtist(profile)}><RefreshCw size={13}/>{syncingProfile===profile.id?'Synchronising…':'Sync catalogue'}</button></td></tr>)}</tbody></table></div>}
    </section>
    <section className="panel">
      <div className="row"><div><div className="panel-title">Synchronised catalogue</div><div className="panel-note">Imported platform metadata, separated from REIDAR's canonical catalogue and royalty records.</div></div><span className="pill">{catalogueItems.length} records</span></div>
      {catalogueItems.length===0?<p className="panel-note" style={{marginTop:14}}>No catalogue items have been synchronised yet.</p>:<div className="table-wrap" style={{marginTop:14}}><table><thead><tr><th>RELEASE / TRACK</th><th>TYPE</th><th>ARTIST</th><th>ISRC / RELEASE DATE</th><th>SOURCE</th></tr></thead><tbody>{catalogueItems.map(item=><tr key={item.id}><td><div style={{display:'flex',alignItems:'center',gap:9}}>{item.artwork_url?<img src={item.artwork_url} alt="" width="36" height="36" style={{objectFit:'cover',borderRadius:4}}/>:null}<div><b>{item.title}</b><div className="panel-note">{item.album_name||''}</div></div></div></td><td>{item.entity_type}</td><td>{item.artist_name||'—'}</td><td>{item.isrc||item.release_date||'—'}</td><td>{item.platform==='apple_music'?'Apple Music':'Spotify'}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="panel">
      <div className="row"><div><div className="panel-title">Music platform integrations</div><div className="panel-note">Live public catalogue search for Spotify and Apple Music. Credentials stay on the server.</div></div><span className="pill">Catalogue connectors</span></div>
      <div className="integration-grid">{providers.map(provider => <div className="integration-card" key={provider.id}>
        <div className="row"><div className="integration-logo"><Music2 size={19}/></div><span className={configured.includes(provider.id) ? 'pill' : provider.priority === 'P0' ? 'pill warn' : 'pill'}>{configured.includes(provider.id) ? 'API responded' : provider.priority === 'P0' ? 'Needs credentials' : 'Planned'}</span></div>
        <h3>{provider.name}</h3><p className="panel-note">{provider.note}</p>
        <div className="integration-meta"><span>AUTHENTICATION</span><b>{provider.method}</b></div>
        <div className="row"><span className="panel-note">Priority {provider.priority}</span>{provider.priority === 'P0' ? <span className="panel-note">Live search</span> : <span className="panel-note">Not enabled</span>}</div>
      </div>)}</div>
      {isDemo ? <div className="guardrail" style={{marginTop:16}}><AlertTriangle size={16}/><span>Demo accounts cannot access live music platform APIs or save catalogue mappings.</span></div> : null}
    </section>

    <section className="panel">
      <div className="panel-title">Search a music catalogue</div>
      <p className="panel-note">Search a live platform catalogue, inspect the returned metadata, then propose a match to an existing REIDAR asset. Search results are not imported automatically.</p>
      <form onSubmit={searchCatalogue} className="grid2" style={{alignItems:'end',marginTop:16}}>
        <div><label className="metric-label">MUSIC PLATFORM</label><select className="input" value={platform} onChange={event => setPlatform(event.target.value as 'spotify' | 'apple_music')}><option value="spotify">Spotify</option><option value="apple_music">Apple Music</option></select></div>
        {platform === 'apple_music' ? <div><label className="metric-label">STOREFRONT</label><select className="input" value={storefront} onChange={event => setStorefront(event.target.value)}><option value="ng">Nigeria (NG)</option><option value="us">United States (US)</option><option value="gb">United Kingdom (GB)</option><option value="gh">Ghana (GH)</option><option value="za">South Africa (ZA)</option></select></div> : <div><label className="metric-label">SEARCH QUERY</label><input className="input" value={query} onChange={event => setQuery(event.target.value)} placeholder="Track title, artist or keywords"/> </div>}
        {platform === 'apple_music' ? <div style={{gridColumn:'1 / -1'}}><label className="metric-label">SEARCH QUERY</label><input className="input" value={query} onChange={event => setQuery(event.target.value)} placeholder="Track title, artist or keywords"/></div> : null}
        <button className="btn primary" disabled={busy || isDemo} type="submit"><Search size={14}/>{busy ? 'Searching…' : 'Search catalogue'}</button>
      </form>
      {error ? <p className="panel-note" style={{color:'#ff9c91',marginTop:12}}>{error}</p> : null}
      {notice ? <p className="success-note" style={{marginTop:12}}><CheckCircle2 size={15}/>{notice}</p> : null}
      {results.length > 0 ? <div className="table-wrap" style={{marginTop:18}}><table><thead><tr><th>TRACK</th><th>PLATFORM METADATA</th><th>REIDAR ASSET TO MATCH</th><th>ACTION</th></tr></thead><tbody>{results.map(result => <tr key={`${result.platform}:${result.externalId}`}>
        <td><div style={{display:'flex',gap:10,alignItems:'center'}}>{result.artworkUrl ? <img src={result.artworkUrl} alt="" width="42" height="42" style={{objectFit:'cover',borderRadius:5}}/> : null}<div><b>{result.title}</b><div className="panel-note">{result.artistName}</div></div></div></td>
        <td><div>{result.albumName || 'Album not provided'}</div><div className="panel-note">{result.isrc ? `ISRC ${result.isrc}` : 'ISRC not provided'} · {result.releaseDate || 'Release date unavailable'}</div>{result.platformUrl ? <a href={result.platformUrl} target="_blank" rel="noreferrer" className="panel-note">Open on platform <ExternalLink size={11} style={{display:'inline'}}/></a> : null}</td>
        <td><select className="input" value={selectedAssets[result.externalId] || ''} onChange={event => setSelectedAssets(current => ({...current,[result.externalId]:event.target.value}))}><option value="">Select REIDAR asset</option>{assets.map(asset => <option key={asset.id} value={asset.id}>{asset.title} · {asset.artist_name || 'Unknown artist'}</option>)}</select></td>
        <td><button className="btn" disabled={busy || !selectedAssets[result.externalId] || isDemo} onClick={() => void propose(result)}>Propose match</button></td>
      </tr>)}</tbody></table></div> : null}
      {!loading && assets.length === 0 && !isDemo ? <div className="guardrail" style={{marginTop:16}}><AlertTriangle size={16}/><span>No REIDAR catalogue assets were found in this workspace. Add a track to Catalogue first, then return here to map the platform result.</span></div> : null}
    </section>

    <section className="panel">
      <div className="row"><div><div className="panel-title">External catalogue ID mappings</div><div className="panel-note">Proposed mappings require human confirmation. Conflicting external IDs are not automatically reassigned.</div></div><button className="btn" disabled={loading || busy} onClick={() => {setLoading(true);void refresh();}}><RefreshCw size={13}/> Refresh</button></div>
      {loading ? <p className="panel-note" style={{marginTop:16}}>Loading workspace catalogue…</p> : mappings.length === 0 ? <p className="panel-note" style={{marginTop:16}}>No external catalogue mappings have been saved yet.</p> : <div className="table-wrap" style={{marginTop:14}}><table><thead><tr><th>REIDAR ASSET</th><th>PLATFORM</th><th>EXTERNAL ID</th><th>MATCH</th><th>STATUS</th><th></th></tr></thead><tbody>{mappings.map(mapping => {const asset = assetById.get(mapping.asset_id); const payload = mapping.source_payload || {}; return <tr key={mapping.id}><td>{asset?.title || 'Asset record'}</td><td>{mapping.platform === 'apple_music' ? 'Apple Music' : 'Spotify'}</td><td><code>{mapping.external_id}</code><div className="panel-note">{String(payload.title || '')}</div></td><td>{mapping.confidence ?? '—'}%</td><td><span className={mapping.match_status === 'confirmed' ? 'pill' : 'pill warn'}>{mapping.match_status}</span></td><td>{mapping.match_status === 'proposed' ? <button className="btn" disabled={busy || isDemo} onClick={() => void confirm(mapping.id)}>Confirm</button> : null}</td></tr>;})}</tbody></table></div>}
    </section>

    <div className="grid2"><div className="panel"><div className="panel-title">Data REIDAR can retrieve</div><div className="activity"><CheckCircle2 color="#39d6bd" size={16}/><div><b>Catalogue metadata</b><p className="panel-note">Track, artist, album, external IDs, ISRC and release date when supplied.</p></div></div><div className="activity"><AlertTriangle color="#eab76a" size={16}/><div><b>Streaming performance</b><p className="panel-note">Not included in this first connector release. Availability depends on each platform's access programme.</p></div></div></div><div className="panel"><div className="panel-title">Financial data boundary</div><div className="guardrail"><ShieldCheck size={17}/><span>Streaming catalogue data is not royalty financial data. Earnings, deductions and payouts must come from distributor statements, authorised financial integrations or uploaded royalty reports. No stream count is converted into money.</span></div></div></div>
  </div>;
}
