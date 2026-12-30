import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isSameSong, licenseFromUrl, makeTrack, parseDuration, savedTracks } from '../normaliseTrack';
import { createOnlineSearch, openStream, withoutDuplicates } from '../sourceManager';
import { sourceById } from '../sourceRegistry';
import { SourceError } from '../sourceTypes';

const song = (source, id, over = {}) => makeTrack(source, { sourceId: id, title: `Song ${id}`, artist: 'A', duration: 100, link: 'https://x.example/', ...over });

describe('tracks', () => {
  it('only keep known fields, with safe links', () => {
    const t = makeTrack('x', { sourceId: 1, title: ' A\u0000  b ', link: 'javascript:alert(1)', artwork: 'http://img.example/a.jpg', url: 'https://signed', token: 's' });
    expect(t).toEqual({ id: 'x:1', source: 'x', sourceId: '1', title: 'A b', artist: 'Unknown Artist', album: '', duration: 0, artwork: 'https://img.example/a.jpg', link: null, license: null, playback: 'full' });
    expect(makeTrack('x', { sourceId: 1 })).toBeNull();
  });

  it('are checked when they come back from storage or a backup', () => {
    const good = song('audius', 'a');
    expect(savedTracks([{ ...good, artwork: '/logo.png', stream: 'https://temporary' }, song('apple', 'p', { playback: 'preview' }), null, 'x', { source: '../x', sourceId: 'a', title: 'b' }])).toEqual([good]);
    expect(savedTracks(undefined)).toEqual([]);
  });

  it('read durations and licences', () => {
    expect(['116.06', '01:56', '1:02:03', 90, '', undefined, 'x'].map(parseDuration)).toEqual([116.06, 116, 3723, 90, 0, 0, 0]);
    expect(licenseFromUrl('http://creativecommons.org/licenses/by-nc-sa/3.0/').name).toBe('CC BY-NC-SA 3.0');
    expect(licenseFromUrl('https://creativecommons.org/publicdomain/zero/1.0/').name).toBe('CC0');
    expect(licenseFromUrl('https://example.com')).toBeNull();
  });

  it('recognise the same song', () => {
    const a = song('x', 1, { title: 'Déjà Vu (feat. Someone)', artist: 'The Band' });
    expect(isSameSong(a, song('y', 2, { title: 'Deja vu', artist: 'the band', duration: 102 }))).toBe(true);
    expect(isSameSong(a, song('y', 2, { title: 'Deja vu', artist: 'the band', duration: 200 }))).toBe(false);
    expect(isSameSong(a, song('y', 2, { title: 'Deja vu', artist: 'Cover Band' }))).toBe(false);
  });

  it('hide a preview of a song that is there in full', () => {
    const [full, previews] = withoutDuplicates([
      { id: 'x', tracks: [song('x', 1)] },
      { id: 'apple', tracks: [song('apple', 1, { playback: 'preview' }), song('apple', 2, { playback: 'preview' })] },
    ]);
    expect(full.tracks).toHaveLength(1);
    expect(previews.tracks.map((t) => t.id)).toEqual(['apple:2']);
  });
});

describe('searching', () => {
  let one;
  let two;
  let search;
  const states = () => Object.fromEntries(search.getState().sections.map((s) => [s.id, `${s.status} ${s.tracks.length}`]));

  beforeEach(() => {
    vi.useFakeTimers();
    one = { id: 'one', name: 'One', search: vi.fn(async (q, { cursor }) => ({ tracks: [song('one', `${q}${cursor ?? 0}`), song('one', 'same')], next: cursor ? null : 1 })), featured: vi.fn(async () => [song('one', 'top')]) };
    two = { id: 'two', name: 'Two', search: vi.fn(async (q) => ({ tracks: [song('two', q)], next: null })) };
    search = createOnlineSearch({ sources: async (off) => [one, two].filter((s) => !off.includes(s.id)), debounce: 450, now: () => 0 });
  });
  afterEach(() => vi.useRealTimers());

  const type = async (text) => {
    for (let i = 1; i <= text.length; i += 1) {
      search.setQuery(text.slice(0, i));
      await vi.advanceTimersByTimeAsync(100);
    }
  };

  it('waits for the typing to stop', async () => {
    await type('jazz');
    expect(one.search).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(450);
    expect(one.search).toHaveBeenCalledTimes(1);
    expect(one.search.mock.calls[0][0]).toBe('jazz');
    expect(states()).toEqual({ one: 'done 2', two: 'done 1' });
  });

  it('searches at once on Return', async () => {
    search.setQuery('jazz');
    search.submit();
    await vi.advanceTimersByTimeAsync(0);
    search.submit();
    await vi.advanceTimersByTimeAsync(1000);
    expect(one.search).toHaveBeenCalledTimes(1);
  });

  it('cancels the last search, and ignores its results', async () => {
    let finish;
    let signal;
    one.search = vi.fn((q, options) => {
      if (q !== 'old') return Promise.resolve({ tracks: [song('one', q)], next: null });
      signal = options.signal;
      return new Promise((r) => { finish = r; });
    });
    search.setQuery('old');
    await vi.advanceTimersByTimeAsync(500);
    search.setQuery('new');
    expect(signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(500);
    finish({ tracks: [song('one', 'old')], next: null });
    await vi.advanceTimersByTimeAsync(0);
    expect(search.getState().sections[0].tracks.map((t) => t.id)).toEqual(['one:new']);
  });

  it('loads more, without repeats, and stops at the end', async () => {
    search.setQuery('jazz');
    await vi.advanceTimersByTimeAsync(500);
    search.more('one');
    search.more('one');
    await vi.advanceTimersByTimeAsync(0);
    expect(search.getState().sections[0].tracks.map((t) => t.sourceId)).toEqual(['jazz0', 'same', 'jazz1']);
    search.more('one');
    search.more('two');
    expect(one.search).toHaveBeenCalledTimes(2);
    expect(two.search).toHaveBeenCalledTimes(1);
  });

  it('keeps one source’s failure to itself, and tries again', async () => {
    one.search.mockRejectedValueOnce(new SourceError('timeout'));
    search.setQuery('jazz');
    await vi.advanceTimersByTimeAsync(500);
    expect(states()).toEqual({ one: 'error 0', two: 'done 1' });
    expect(search.getState().sections[0].error).toBe('timeout');
    search.more('one');
    await vi.advanceTimersByTimeAsync(0);
    expect(states().one).toBe('done 2');
  });

  it('remembers recent results', async () => {
    for (const q of ['jazz', 'soul', 'jazz']) {
      search.setQuery(q);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(one.search).toHaveBeenCalledTimes(2);
  });

  it('features songs before anything is typed, asks for nothing once closed, and leaves out a source turned off', async () => {
    search.setQuery('');
    await vi.advanceTimersByTimeAsync(0);
    expect(states()).toEqual({ one: 'done 1' });
    search.setQuery('jazz');
    search.setQuery(null);
    await vi.advanceTimersByTimeAsync(1000);
    expect(one.search).not.toHaveBeenCalled();
    search.setQuery('jazz', ['one']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(states()).toEqual({ two: 'done 1' });
  });
});

describe('opening a stream', () => {
  const audius = sourceById('audius');
  afterEach(() => vi.restoreAllMocks());

  it('asks about the song again only after a failure', async () => {
    const details = vi.spyOn(audius, 'getTrackDetails').mockResolvedValue(song('audius', 'a'));
    expect(await openStream(song('audius', 'a'))).toMatchObject({ format: 'mp3', stream: true });
    expect(details).not.toHaveBeenCalled();
    await openStream(song('audius', 'a'), { retry: true });
    expect(details).toHaveBeenCalledTimes(1);
  });

  it('says when a song has gone, or may not be played', async () => {
    const details = vi.spyOn(audius, 'getTrackDetails').mockResolvedValue(null);
    await expect(openStream(song('audius', 'a'), { retry: true })).rejects.toMatchObject({ reason: 'gone' });
    details.mockResolvedValue(song('audius', 'a', { playback: 'none' }));
    await expect(openStream(song('audius', 'a'), { retry: true })).rejects.toMatchObject({ reason: 'unavailable' });
    await expect(openStream(song('nowhere', 'a'))).rejects.toMatchObject({ reason: 'unavailable' });
  });
});
