// Online music sources: the shapes everything here shares.
//
// A provider (providers/*.js) is a plain object. It fetches and translates; it never touches
// React, Howler or the page.
//
//   id, name, home            'audius', 'Audius', 'https://…'
//   playback                  what its songs offer: 'full' or 'preview'
//   available()               optional, async: false when this copy of iWeb isn't set up for it
//   featured({ signal })      optional: tracks to show before anything is typed
//   search(query, { cursor, signal })  -> { tracks, next }   next: a cursor, or null at the end
//   getTrackDetails(track, { signal }) -> track, or null when the provider no longer has it
//   resolvePlayback(track, { signal, retry }) -> { url, format }   asked for on every play, never
//                             saved. `retry`: the last address failed, or was too slow
//   getArtwork(track)         -> URL or null
//
// A track (normaliseTrack.js makes them):
//   { id: 'audius:YmJWK', source, sourceId, title, artist, album, duration, artwork, link,
//     license: { name, url } | null, playback: 'full' | 'preview' | 'none' }

/** By source ID. Here, not in the providers, so a song's source can be named without loading them. */
export const SOURCE_NAMES = { audius: 'Audius', archive: 'Internet Archive', jamendo: 'Jamendo', apple: 'Apple Music' };

export const FULL = 'full';
export const PREVIEW = 'preview';
export const NONE = 'none';

/**
 * Something a source couldn't do. `reason`: 'offline' | 'network' | 'timeout' | 'busy' |
 * 'service' | 'gone' (no longer there) | 'unavailable' (there, but not to be played).
 */
export class SourceError extends Error {
  constructor(reason, message = reason) {
    super(message);
    this.name = 'SourceError';
    this.reason = reason;
  }
}
