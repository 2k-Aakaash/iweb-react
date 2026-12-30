import { afterEach, describe, expect, it, vi } from 'vitest';
import { proxyMusic } from '../../../../../api/_musicProxy';
import { jamendo } from '../providers/jamendo';

const RESULT = { id: '1', name: 'Song', duration: 120, artist_name: 'Band', album_name: 'LP', image: 'https://i.example/a.jpg', shareurl: 'https://www.jamendo.com/track/1', license_ccurl: 'http://creativecommons.org/licenses/by-nc-nd/3.0/', audio: 'https://stream.example/1', extra: 'x' };
const ok = (results) => async () => ({ ok: true, json: async () => ({ headers: { status: 'success' }, results }) });
const ask = async (params, id = 'secret-id', fetcher = ok([RESULT])) => {
  const r = await proxyMusic(new URLSearchParams(params), id, fetcher);
  return { status: r.status, body: JSON.parse(r.body), raw: r.body };
};

describe('the server proxy', () => {
  it('says whether it is set up, and never sends the client ID', async () => {
    expect((await ask({ op: 'status' }, '')).body).toEqual({ jamendo: false });
    expect((await ask({ op: 'search', q: 'jazz' }, '')).status).toBe(503);
    const fetcher = vi.fn(ok([RESULT]));
    const found = await ask({ op: 'search', q: 'jazz' }, 'secret-id', fetcher);
    expect(fetcher.mock.calls[0][0].searchParams.get('client_id')).toBe('secret-id');
    expect(found.raw).not.toMatch(/secret-id|stream\.example|extra/);
  });

  it('checks what it is asked', async () => {
    expect((await ask({ op: 'track', id: '1&x=2' })).status).toBe(400);
    expect((await ask({ op: 'search', q: 'a' })).status).toBe(400);
    expect((await ask({ op: 'search', q: 'jazz', offset: '-1' })).status).toBe(400);
    expect((await ask({ op: 'else' })).status).toBe(400);
  });

  it('hides upstream failures', async () => {
    const failed = await ask({ op: 'search', q: 'jazz' }, 'secret-id', async () => ({ ok: true, json: async () => ({ headers: { status: 'failed', error_message: 'secret-id is bad' }, results: [] }) }));
    expect(failed).toMatchObject({ status: 502, raw: expect.not.stringContaining('secret-id') });
  });
});

describe('the source', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('works through the proxy', async () => {
    vi.stubEnv('VITE_API_ORIGIN', 'https://iweb.test');
    vi.stubGlobal('fetch', async (url) => {
      const r = await proxyMusic(new URL(url).searchParams, 'secret-id', ok([RESULT]));
      return { ok: r.status < 400, status: r.status, text: async () => r.body };
    });
    expect(await jamendo.available()).toBe(true);
    const { tracks } = await jamendo.search('song');
    expect(tracks[0]).toMatchObject({ id: 'jamendo:1', artist: 'Band', license: { name: 'CC BY-NC-ND 3.0' }, link: 'https://www.jamendo.com/track/1' });
    expect(await jamendo.resolvePlayback(tracks[0])).toEqual({ url: 'https://stream.example/1', format: 'mp3' });
    vi.unstubAllEnvs();
  });
});
