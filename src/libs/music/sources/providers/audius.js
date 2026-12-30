// Audius (audius.co): artists publish here themselves, and the open API streams full songs to
// other apps, except where the artist turned that off. No key needed for reading.
// Docs: https://docs.audius.co/api
import { fetchJson } from '../http.js';
import { makeTrack } from '../normaliseTrack.js';
import { FULL, NONE, SOURCE_NAMES } from '../sourceTypes.js';

const API = 'https://api.audius.co/v1';
// Audius asks each app to send a name of its own with its requests.
const APP_NAME = 'web-music-player';
const PAGE = 20;

function url(path, params = {}) {
  const out = new URL(`${API}${path}`);
  Object.entries({ ...params, app_name: APP_NAME }).forEach(([k, v]) => out.searchParams.set(k, v));
  return out.href;
}

function toTrack(t) {
  if (!t || t.is_delete || t.is_unlisted || t.is_available === false) return null;
  // Songs for buyers or followers only: listed, not playable here.
  const open = t.is_streamable !== false && t.access?.stream !== false;
  return makeTrack('audius', {
    sourceId: t.id,
    title: t.title,
    artist: t.user?.name,
    album: t.album_backlink?.playlist_name,
    duration: t.duration,
    artwork: t.artwork?.['480x480'] ?? t.artwork?.['150x150'],
    link: t.permalink ? `https://audius.co${t.permalink}` : null,
    license: t.license ? { name: t.license } : null,
    playback: open ? FULL : NONE,
  });
}

const toTracks = (body) => (Array.isArray(body?.data) ? body.data : []).map(toTrack).filter(Boolean);

export const audius = {
  id: 'audius',
  name: SOURCE_NAMES.audius,
  home: 'https://audius.co',
  playback: FULL,

  async featured({ signal } = {}) {
    return toTracks(await fetchJson(url('/tracks/trending', { time: 'week', limit: 12 }), { signal }));
  },

  async search(query, { cursor, signal } = {}) {
    const offset = cursor ?? 0;
    const body = await fetchJson(url('/tracks/search', { query, limit: PAGE, offset }), { signal });
    return { tracks: toTracks(body), next: body?.data?.length === PAGE ? offset + PAGE : null };
  },

  async getTrackDetails(track, { signal } = {}) {
    return toTrack((await fetchJson(url(`/tracks/${encodeURIComponent(track.sourceId)}`), { signal }))?.data);
  },

  // Answers with a redirect to a signed file, made anew each time: nothing here goes stale.
  async resolvePlayback(track) {
    return { url: url(`/tracks/${encodeURIComponent(track.sourceId)}/stream`), format: 'mp3' };
  },

  getArtwork: (track) => track.artwork,
};
