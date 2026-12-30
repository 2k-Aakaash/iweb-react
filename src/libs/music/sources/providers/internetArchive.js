// The Internet Archive (archive.org): netlabel releases and the Free Music Archive's collection,
// only where the item states a Creative Commons or public-domain licence. Being on the Archive
// isn't a licence in itself. Search finds releases; each one's file list gives its songs.
// Docs: https://archive.org/developers/
import { fetchJson } from '../http.js';
import { cleanText, licenseFromUrl, makeTrack, parseDuration } from '../normaliseTrack.js';
import { FULL, SOURCE_NAMES } from '../sourceTypes.js';

const HOST = 'https://archive.org';
const COLLECTIONS = 'collection:(netlabels OR freemusicarchive) AND licenseurl:*creativecommons*';
const RELEASES = 6; // a page; each needs a request of its own
const SONGS_EACH = 4;
// Best first: what the Archive makes for streaming, then what was uploaded.
const FORMATS = ['vbr mp3', '320kbps mp3', '256kbps mp3', '192kbps mp3', '128kbps mp3', 'mp3', 'ogg vorbis', '64kbps mp3'];

const LIGHT_FORMAT = 'ogg vorbis'; // smaller, and without the cover some MP3s carry before the sound

const words = (query) => query.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const stem = (name) => name.replace(/\.\w+$/, '');
const first = (value) => (Array.isArray(value) ? value[0] : value);
const artwork = (item) => `${HOST}/services/img/${encodeURIComponent(item)}`;

function searchUrl(query, page) {
  const w = words(query).join(' ');
  const out = new URL(`${HOST}/advancedsearch.php`);
  out.searchParams.set('q', `mediatype:audio AND ${COLLECTIONS} AND (title:(${w})^4 OR creator:(${w})^4 OR (${w}))`);
  out.searchParams.append('fl[]', 'identifier');
  out.searchParams.set('rows', RELEASES);
  out.searchParams.set('page', page);
  out.searchParams.set('output', 'json');
  return out.href;
}

const prettyName = (file) => file.replace(/^.*\//, '').replace(/\.\w+$/, '').replace(/_/g, ' ').replace(/^\d{1,3}[\s.-]+/, '');

/** Every song of a release, from its metadata. */
export function songsOf(body) {
  const meta = body?.metadata;
  const license = licenseFromUrl(first(meta?.licenseurl));
  if (!meta?.identifier || !license || body.is_dark || meta['access-restricted-item']) return [];
  const files = (body.files ?? []).filter((f) => f?.name && f.private !== 'true');
  const byName = new Map(files.map((f) => [f.name, f]));
  const format = FORMATS.find((name) => files.some((f) => f.format?.toLowerCase() === name));
  const seen = new Set(); // a song uploaded in two formats has an MP3 made from each
  const songs = files.filter((f) => format && f.format?.toLowerCase() === format && !seen.has(stem(f.name)) && seen.add(stem(f.name)));
  return songs.map((file) => {
    // The Archive's MP3s often carry no tags; the upload they were made from does.
    const original = byName.get(file.original) ?? file;
    return makeTrack('archive', {
      sourceId: `${meta.identifier}/${file.name}`,
      title: cleanText(file.title || original.title) || prettyName(file.name),
      artist: file.artist || original.artist || file.creator || original.creator || first(meta.creator),
      album: first(meta.title),
      duration: parseDuration(file.length || original.length),
      artwork: artwork(meta.identifier),
      link: `${HOST}/details/${encodeURIComponent(meta.identifier)}`,
      license,
      playback: FULL,
    });
  }).filter(Boolean);
}

/** The songs of a release that fit the search: those named in it first. */
function bestSongs(songs, query) {
  const wanted = words(query);
  const score = (song) => {
    const title = song.title.toLowerCase();
    return wanted.filter((w) => title.includes(w)).length;
  };
  return songs.map((song, i) => ({ song, i, s: score(song) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, SONGS_EACH)
    .map(({ song }) => song);
}

const release = (identifier, signal) => fetchJson(`${HOST}/metadata/${encodeURIComponent(identifier)}`, { signal });

export const internetArchive = {
  id: 'archive',
  name: SOURCE_NAMES.archive,
  home: HOST,
  playback: FULL,

  async search(query, { cursor, signal } = {}) {
    if (!words(query).length) return { tracks: [], next: null };
    const page = cursor ?? 1;
    const body = await fetchJson(searchUrl(query, page), { signal });
    const found = body?.response?.docs ?? [];
    const lists = await Promise.allSettled(found.map((doc) => release(doc.identifier, signal)));
    signal?.throwIfAborted();
    const loaded = lists.filter((r) => r.status === 'fulfilled');
    if (found.length && !loaded.length) throw lists[0].reason;
    return {
      tracks: loaded.flatMap((r) => bestSongs(songsOf(r.value), query)),
      next: page * RELEASES < (body?.response?.numFound ?? 0) ? page + 1 : null,
    };
  },

  async getTrackDetails(track, { signal } = {}) {
    const body = await release(track.sourceId.split('/')[0], signal);
    return songsOf(body).find((song) => song.sourceId === track.sourceId) ?? null;
  },

  // The second time, a lighter copy if the Archive has one: the first may only have been slow.
  async resolvePlayback(track, { signal, retry = false } = {}) {
    let file = track.sourceId;
    if (retry) {
      const [item] = file.split('/');
      const light = (await release(item, signal)).files?.find((f) => f.format?.toLowerCase() === LIGHT_FORMAT && `${item}/${stem(f.name)}` === stem(file));
      if (light) file = `${item}/${light.name}`;
    }
    return { url: `${HOST}/download/${file.split('/').map(encodeURIComponent).join('/')}`, format: file.split('.').pop().toLowerCase() };
  },

  getArtwork: (track) => artwork(track.sourceId.split('/')[0]),
};
