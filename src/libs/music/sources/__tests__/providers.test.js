import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appleMusic } from '../providers/appleMusic';
import { audius } from '../providers/audius';
import { internetArchive } from '../providers/internetArchive';

const reply = (body, status = 200) => ({ ok: status < 400, status, text: async () => JSON.stringify(body) });
let requests;
let answer;

beforeEach(() => {
  requests = [];
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    requests.push(new URL(url));
    return answer(new URL(url));
  }));
});
afterEach(() => vi.unstubAllGlobals());

const audiusSong = (over = {}) => ({
  id: 'abc', title: 'Song', duration: 200, is_streamable: true, access: { stream: true }, permalink: '/artist/song', license: 'All rights reserved',
  user: { name: 'Artist' }, artwork: { '480x480': 'https://node.example/480x480.jpg' }, stream: { url: 'https://signed.example/temporary' }, ...over,
});

describe('Audius', () => {
  it('finds songs, and marks those it may not play', async () => {
    answer = () => reply({ data: [audiusSong(), audiusSong({ id: 'paid', access: { stream: false } }), audiusSong({ id: 'x', is_delete: true })] });
    const { tracks, next } = await audius.search('jazz & soul');
    expect(requests[0].searchParams.get('query')).toBe('jazz & soul');
    expect(tracks.map((t) => [t.id, t.playback])).toEqual([['audius:abc', 'full'], ['audius:paid', 'none']]);
    expect(tracks[0]).toMatchObject({ artist: 'Artist', link: 'https://audius.co/artist/song', license: { name: 'All rights reserved', url: null } });
    expect(JSON.stringify(tracks)).not.toContain('temporary');
    expect(next).toBeNull();
  });

  it('pages', async () => {
    answer = () => reply({ data: Array.from({ length: 20 }, (_, i) => audiusSong({ id: `t${i}` })) });
    expect((await audius.search('a', { cursor: 20 })).next).toBe(40);
    expect(requests[0].searchParams.get('offset')).toBe('20');
  });

  it('gives a stream address without asking first', async () => {
    const { url, format } = await audius.resolvePlayback({ sourceId: 'abc' });
    expect(url).toMatch(/^https:\/\/api\.audius\.co\/v1\/tracks\/abc\/stream\?/);
    expect(format).toBe('mp3');
    expect(requests).toHaveLength(0);
  });
});

describe('Internet Archive', () => {
  const release = (over = {}) => ({
    metadata: { identifier: 'rel1', title: 'Album', creator: ['Band'], licenseurl: 'http://creativecommons.org/licenses/by/3.0/', ...over },
    files: [
      { name: '01 one.flac', format: 'Flac', title: 'One', length: '61.5' },
      { name: '01 one.mp3', format: 'VBR MP3', original: '01 one.flac', length: '01:01' },
      { name: '01 one_64kb.mp3', format: '64Kbps MP3', original: '01 one.flac', length: '01:01' },
      { name: 'cd 2/02_blue_moon.mp3', format: 'VBR MP3', length: '2:00' },
      { name: 'cover.jpg', format: 'JPEG' },
    ],
  });
  const both = (body) => (url) => reply(url.pathname.startsWith('/metadata/') ? body : { response: { numFound: 20, docs: [{ identifier: 'rel1' }] } });

  it('turns releases into songs, the best match first', async () => {
    answer = both(release());
    const { tracks, next } = await internetArchive.search('blue moon');
    expect(tracks.map((t) => [t.title, t.artist, t.album, t.duration])).toEqual([['blue moon', 'Band', 'Album', 120], ['One', 'Band', 'Album', 61]]);
    expect(tracks[0].license).toEqual({ name: 'CC BY 3.0', url: 'https://creativecommons.org/licenses/by/3.0/' });
    expect(next).toBe(2);
    expect(await internetArchive.resolvePlayback(tracks[0])).toEqual({ url: 'https://archive.org/download/rel1/cd%202/02_blue_moon.mp3', format: 'mp3' });
  });

  it('lists a song once, and offers its lighter copy the second time', async () => {
    const body = release();
    body.files.push({ name: '01 one.ogg', format: 'Ogg Vorbis' }, { name: '01 one.MP3', format: 'VBR MP3' });
    answer = both(body);
    const { tracks } = await internetArchive.search('one');
    expect(tracks.map((t) => t.title)).toEqual(['One', 'blue moon']);
    expect((await internetArchive.resolvePlayback(tracks[0], { retry: true })).url).toBe('https://archive.org/download/rel1/01%20one.ogg');
    expect((await internetArchive.resolvePlayback(tracks[1], { retry: true })).url).toMatch(/02_blue_moon\.mp3$/);
  });

  it('leaves out releases without an open licence', async () => {
    answer = both(release({ licenseurl: undefined }));
    expect((await internetArchive.search('one')).tracks).toEqual([]);
  });

  it("doesn't let a search change the query", async () => {
    answer = () => reply({ response: { numFound: 0, docs: [] } });
    await internetArchive.search('x) OR collection:(secret');
    expect(requests[0].searchParams.get('q')).toContain('title:(x or collection secret)^4');
    await internetArchive.search('?!');
    expect(requests).toHaveLength(1);
  });

  it('knows when a song has gone', async () => {
    answer = both(release());
    expect(await internetArchive.getTrackDetails({ sourceId: 'rel1/01 one.mp3' })).toMatchObject({ title: 'One' });
    expect(await internetArchive.getTrackDetails({ sourceId: 'rel1/lost.mp3' })).toBeNull();
  });
});

describe('Apple previews', () => {
  it('are offered on the website, not in the extension, which Apple refuses', () => {
    vi.stubGlobal('location', { protocol: 'https:' });
    expect(appleMusic.available()).toBe(true);
    vi.stubGlobal('location', { protocol: 'chrome-extension:' });
    expect(appleMusic.available()).toBe(false);
  });

  const song = { kind: 'song', trackId: 7, trackName: 'Hit', artistName: 'Star', collectionName: 'LP', trackTimeMillis: 180000, previewUrl: 'https://audio.example/p.m4a', trackViewUrl: 'https://music.apple.com/x', artworkUrl100: 'https://img.example/a.png/100x100bb.jpg' };

  it('are marked as previews, without their address', async () => {
    answer = () => reply({ results: [song, { ...song, trackId: 8, previewUrl: undefined }] });
    const { tracks } = await appleMusic.search('hit');
    expect(tracks.map((t) => t.playback)).toEqual(['preview', 'none']);
    expect(tracks[0].artwork).toBe('https://img.example/a.png/200x200bb.jpg');
    expect(JSON.stringify(tracks)).not.toContain('p.m4a');
    expect(await appleMusic.resolvePlayback(tracks[0])).toEqual({ url: 'https://audio.example/p.m4a', format: 'm4a' });
    expect(requests).toHaveLength(1);
  });

  it('look up one that is not from this session', async () => {
    answer = () => reply({ results: [{ ...song, trackId: 99 }] });
    expect((await appleMusic.resolvePlayback({ sourceId: '99' })).url).toBe('https://audio.example/p.m4a');
    answer = () => reply({ results: [] });
    await expect(appleMusic.resolvePlayback({ sourceId: '100' })).rejects.toMatchObject({ reason: 'gone' });
  });
});

describe('errors', () => {
  it.each([[404, 'gone'], [429, 'busy'], [500, 'service']])('HTTP %i is "%s"', async (status, reason) => {
    answer = () => reply({}, status);
    await expect(audius.search('a')).rejects.toMatchObject({ reason });
  });

  it('tells a lost connection from a cancelled request', async () => {
    answer = () => { throw new TypeError('Failed to fetch'); };
    await expect(audius.search('a')).rejects.toMatchObject({ reason: 'network' });
    const controller = new AbortController();
    controller.abort();
    await expect(audius.search('a', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});
