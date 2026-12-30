// Apple's iTunes Search API: the mainstream catalogue, as 30-second previews. Apple allows these
// to promote the song, streamed only, credited, next to its badge linking to the song. So a
// preview plays on request and stops: it never joins the queue, a playlist or the favorites.
// Terms: https://performance-partners.apple.com/search-api
import { fetchJson } from '../http.js';
import { makeTrack, safeUrl } from '../normaliseTrack.js';
import { NONE, PREVIEW, SOURCE_NAMES, SourceError } from '../sourceTypes.js';

const API = 'https://itunes.apple.com';
const PAGE = 15;

// Preview addresses from this session's results, so playing one needs no second request.
const previews = new Map();

const country = () => (globalThis.navigator?.language?.match(/-([A-Z]{2})\b/i)?.[1] ?? 'US').toUpperCase();

function toTrack(t) {
  if (t?.kind !== 'song') return null;
  const preview = safeUrl(t.previewUrl);
  const track = makeTrack('apple', {
    sourceId: t.trackId,
    title: t.trackName,
    artist: t.artistName,
    album: t.collectionName,
    duration: (t.trackTimeMillis ?? 0) / 1000,
    artwork: t.artworkUrl100?.replace(/\/100x100(bb)?\./, '/200x200bb.'),
    link: t.trackViewUrl,
    playback: preview ? PREVIEW : NONE,
  });
  if (track && preview) previews.set(track.sourceId, preview);
  return track;
}

const toTracks = (body) => (body?.results ?? []).map(toTrack).filter(Boolean);

async function lookup(track, signal) {
  return toTracks(await fetchJson(`${API}/lookup?id=${encodeURIComponent(track.sourceId)}&country=${country()}`, { signal }))[0] ?? null;
}

export const appleMusic = {
  id: 'apple',
  name: SOURCE_NAMES.apple,
  home: 'https://music.apple.com',
  playback: PREVIEW,

  // Apple lets websites read its answers, but not chrome-extension:// pages.
  available: () => globalThis.location?.protocol !== 'chrome-extension:',

  async search(query, { cursor, signal } = {}) {
    const offset = cursor ?? 0;
    const params = new URLSearchParams({ term: query, media: 'music', entity: 'song', country: country(), limit: PAGE, offset });
    const body = await fetchJson(`${API}/search?${params}`, { signal });
    return { tracks: toTracks(body), next: body?.results?.length === PAGE ? offset + PAGE : null };
  },

  getTrackDetails: (track, { signal } = {}) => lookup(track, signal),

  async resolvePlayback(track, { signal } = {}) {
    if (!previews.has(track.sourceId)) await lookup(track, signal);
    const url = previews.get(track.sourceId);
    if (!url) throw new SourceError('gone');
    return { url, format: 'm4a' };
  },

  getArtwork: (track) => track.artwork,
};
