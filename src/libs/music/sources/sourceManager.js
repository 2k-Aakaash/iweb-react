// Searches every online source at once, and opens a track's stream for the player.
import { isAbort } from './http.js';
import { isSameSong } from './normaliseTrack.js';
import { sourceById, usableSources } from './sourceRegistry.js';
import { FULL, NONE, PREVIEW, SourceError } from './sourceTypes.js';

const DEBOUNCE_MS = 450;
const MIN_LENGTH = 2;
const CACHE_MS = 5 * 60 * 1000;
const CACHE_PAGES = 60;

/**
 * Where to stream `track` from: { url, format, stream: true }. After a stream fails, `retry`
 * asks the source about the track first, to renew its address or learn that it has gone.
 */
export async function openStream(track, { signal, retry = false } = {}) {
  const source = sourceById(track.source);
  if (!source) throw new SourceError('unavailable');
  if (retry) {
    const now = await source.getTrackDetails(track, { signal });
    if (!now) throw new SourceError('gone');
    if (now.playback === NONE) throw new SourceError('unavailable');
  }
  return { ...(await source.resolvePlayback(track, { signal, retry })), stream: true };
}

/** Leaves out a preview when the same song is there in full. */
export function withoutDuplicates(sections) {
  const full = sections.flatMap((s) => s.tracks).filter((t) => t.playback === FULL);
  return sections.map((section) => {
    const tracks = section.tracks.filter((t) => t.playback !== PREVIEW || !full.some((f) => isSameSong(f, t)));
    return tracks.length === section.tracks.length ? section : { ...section, tracks };
  });
}

/**
 * A search as someone types. State (getState, subscribe):
 *   { query, sections: [{ id, name, playback, status, tracks, next, error }] }
 *   status: 'loading' | 'more' (loading another page) | 'done' | 'error'
 * With nothing typed, the sections are what the sources feature.
 */
export function createOnlineSearch({ sources = usableSources, debounce = DEBOUNCE_MS, now = Date.now } = {}) {
  let state = { query: '', sections: [] };
  let off = [];
  let wanted = null; // what's asked for (null: nothing, the view is closed)
  let timer = null;
  let controller = null;
  const listeners = new Set();
  const cache = new Map(); // 'source|query|cursor' -> { at, page }

  function set(next) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  const patch = (id, change) => set({
    ...state,
    sections: state.sections.map((s) => (s.id === id ? { ...s, ...change(s) } : s)),
  });

  async function fetchPage(source, query, cursor, signal) {
    const key = `${source.id}|${query}|${cursor ?? ''}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < CACHE_MS) return hit.page;
    const page = query ? await source.search(query, { cursor, signal }) : { tracks: await source.featured({ signal }), next: null };
    cache.delete(key);
    cache.set(key, { at: now(), page });
    if (cache.size > CACHE_PAGES) cache.delete(cache.keys().next().value);
    return page;
  }

  async function load(source, cursor, signal) {
    const { query } = state;
    patch(source.id, (s) => ({ status: s.tracks.length ? 'more' : 'loading', error: null }));
    try {
      const page = await fetchPage(source, query, cursor, signal);
      if (signal.aborted) return;
      patch(source.id, (s) => {
        const have = new Set(s.tracks.map((t) => t.id));
        const fresh = page.tracks.filter((t) => !have.has(t.id) && have.add(t.id));
        return { status: 'done', tracks: [...s.tracks, ...fresh], next: page.next };
      });
    } catch (error) {
      if (signal.aborted || isAbort(error)) return;
      patch(source.id, () => ({ status: 'error', error: error.reason ?? 'service', next: cursor }));
    }
  }

  async function run() {
    clearTimeout(timer);
    timer = null;
    const query = wanted;
    controller = new AbortController();
    const { signal } = controller;
    const list = (await sources(off)).filter((s) => query || s.featured);
    if (signal.aborted) return;
    set({
      query,
      sections: list.map((source) => ({ id: source.id, name: source.name, playback: source.playback, source, status: 'loading', tracks: [], next: null, error: null })),
    });
    list.forEach((source) => load(source, null, signal));
  }

  function cancel() {
    clearTimeout(timer);
    timer = null;
    controller?.abort();
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** What to look for; null stops (the view closed). `turnedOff`: source IDs to leave out. */
    setQuery(text, turnedOff = []) {
      const query = text === null ? null : text.replace(/\s+/g, ' ').trim();
      const next = query === null || query.length >= MIN_LENGTH ? query : '';
      if (next === wanted && turnedOff.join() === off.join()) return;
      cancel();
      wanted = next;
      off = turnedOff;
      if (next === null) return;
      if (next === '') run();
      else {
        // Waiting for the typing to stop: say so, rather than leave the last results up.
        set({ query: next, sections: state.sections.map((s) => ({ ...s, status: 'loading', tracks: [], next: null, error: null })) });
        timer = setTimeout(run, debounce);
      }
    },

    /** Return was pressed: no need to wait. */
    submit() {
      if (timer) run();
    },

    /** The next page of a source, or the same page again after an error. */
    more(id) {
      const section = state.sections.find((s) => s.id === id);
      if (!section || timer || (section.status !== 'done' && section.status !== 'error')) return;
      if (section.status === 'done' && section.next === null) return;
      load(section.source, section.next, controller.signal);
    },
  };
}
