// Jamendo (jamendo.com): independent artists under Creative Commons licences. Its API needs a
// client ID, which its terms say not to share, so requests go through iWeb's server
// (api/_musicProxy.js, JAMENDO_CLIENT_ID). Without one, this source isn't offered.
import { apiUrl } from '../../../apiBase.js';
import { fetchJson } from '../http.js';
import { licenseFromUrl, makeTrack } from '../normaliseTrack.js';
import { FULL, SOURCE_NAMES, SourceError } from '../sourceTypes.js';

function request(params, signal) {
  const url = apiUrl('/api/music');
  if (!url) throw new SourceError('unavailable');
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return fetchJson(url.href, { signal });
}

const toTrack = (t) => makeTrack('jamendo', {
  sourceId: t.id,
  title: t.name,
  artist: t.artist_name,
  album: t.album_name,
  duration: t.duration,
  artwork: t.image,
  link: t.shareurl,
  license: licenseFromUrl(t.license_ccurl),
  playback: FULL,
});

let configured = null;

export const jamendo = {
  id: 'jamendo',
  name: SOURCE_NAMES.jamendo,
  home: 'https://www.jamendo.com',
  playback: FULL,

  // Asked once a session (again if the server couldn't be reached).
  available() {
    configured ??= request({ op: 'status' }).then((s) => s?.jamendo === true).catch(() => {
      configured = null;
      return false;
    });
    return configured;
  },

  async search(query, { cursor, signal } = {}) {
    const body = await request({ op: 'search', q: query, offset: cursor ?? 0 }, signal);
    return { tracks: (body?.tracks ?? []).map(toTrack).filter(Boolean), next: body?.next ?? null };
  },

  async getTrackDetails(track, { signal } = {}) {
    const { track: found } = await request({ op: 'track', id: track.sourceId }, signal);
    return found ? toTrack(found) : null;
  },

  async resolvePlayback(track, { signal } = {}) {
    const { track: found } = await request({ op: 'track', id: track.sourceId }, signal);
    if (!found?.audio) throw new SourceError('gone');
    return { url: found.audio, format: 'mp3' };
  },

  getArtwork: (track) => track.artwork,
};
