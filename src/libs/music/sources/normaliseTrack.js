// One track shape for every source. Also the gate for saved tracks: only the fields below are
// ever stored, so a stream URL can't be, and a backup file can't bring in anything else.
import { FULL, NONE, PREVIEW } from './sourceTypes.js';

const MAX_TEXT = 300;

export function cleanText(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  // eslint-disable-next-line no-control-regex
  return String(value).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}

/** An https URL (http is upgraded), or null: links and images may come from a backup file. */
export function safeUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    url.protocol = 'https:';
    return url.href;
  } catch {
    return null;
  }
}

/** Seconds from 116.06, '116.06', '01:56' or '1:02:03'; 0 when unknown. */
export function parseDuration(value) {
  const seconds = String(value ?? '').split(':').reduce((total, part) => total * 60 + Number(part), 0);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
}

/** { name, url } for a Creative Commons licence or public-domain URL, or null. */
export function licenseFromUrl(value) {
  const url = safeUrl(value);
  if (!url) return null;
  const [, kind, version] = url.match(/creativecommons\.org\/(?:licenses|publicdomain)\/([a-z-]+)(?:\/([\d.]+))?/i) ?? [];
  if (!kind) return null;
  if (/^mark$/i.test(kind)) return { name: 'Public domain', url };
  if (/^zero$/i.test(kind)) return { name: 'CC0', url };
  return { name: `CC ${kind.toUpperCase()}${version ? ` ${version}` : ''}`, url };
}

/** A track of `source`, or null without an ID and a title. */
export function makeTrack(source, fields) {
  const sourceId = typeof fields.sourceId === 'number' ? String(fields.sourceId) : fields.sourceId;
  const title = cleanText(fields.title);
  if (!source || typeof sourceId !== 'string' || !sourceId || sourceId.length > 1000 || !title) return null;
  const licenseName = cleanText(fields.license?.name);
  return {
    id: `${source}:${sourceId}`,
    source,
    sourceId,
    title,
    artist: cleanText(fields.artist) || 'Unknown Artist',
    album: cleanText(fields.album),
    duration: parseDuration(fields.duration),
    artwork: safeUrl(fields.artwork),
    link: safeUrl(fields.link),
    license: licenseName ? { name: licenseName, url: safeUrl(fields.license.url) } : null,
    playback: [FULL, PREVIEW, NONE].includes(fields.playback) ? fields.playback : FULL,
  };
}

/** Saved tracks, checked: anything malformed is left out. Previews are never saved. */
export function savedTracks(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => (item && typeof item === 'object' && /^[a-z]+$/.test(item.source) ? makeTrack(item.source, item) : null))
    .filter((track) => track && track.playback !== PREVIEW);
}

const plain = (text) => text
  .normalize('NFKD')
  .toLowerCase()
  .replace(/[([](feat|ft|with)\b[^)\]]*[)\]]|\b(feat|ft)\.? .*$/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether two results are the same recording: same title and artist, and about as long. */
export function isSameSong(a, b) {
  if (plain(a.title) !== plain(b.title) || plain(a.artist) !== plain(b.artist)) return false;
  return !a.duration || !b.duration || Math.abs(a.duration - b.duration) <= 3;
}
