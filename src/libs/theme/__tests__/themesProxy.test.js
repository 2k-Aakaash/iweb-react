import { afterEach, describe, expect, it, vi } from 'vitest';
import { proxyThemes } from '../../../../api/_themesProxy.js';

const ask = (params) => proxyThemes(new URLSearchParams(params));

describe('proxyThemes', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('passes on a file of the store release, as a download', async () => {
    const fetch = vi.fn(async () => new Response('zip!'));
    vi.stubGlobal('fetch', fetch);
    const res = await ask({ file: 'paper-ink-1.0.0.zip', v: '12' });
    expect(fetch.mock.calls[0][0]).toBe('https://github.com/2k-Aakaash/iweb-themes/releases/download/store/paper-ink-1.0.0.zip');
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({ 'content-type': 'application/octet-stream', 'content-disposition': 'attachment', 'x-content-type-options': 'nosniff' });
    expect(res.headers['cache-control']).toContain('s-maxage');
    expect(await new Response(res.body).text()).toBe('zip!');
  });

  it('keeps nothing in the cache without an upload id', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}'));
    expect((await ask({ file: 'index.json' })).headers['cache-control']).toBe('no-store');
  });

  it('refuses anything that is not a store file, without going online', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const file of ['', '../x.zip', 'a/b.zip', 'a..zip', 'https://evil.test/a.zip', 'a.html', 'a.zip?x=1', 'other.json', '%2e%2e%2fa.zip']) {
      expect((await ask({ file })).status, file).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('says when a file is gone, too large or unreachable, and never caches that', async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
    expect(await ask({ file: 'a.zip', v: '1' })).toMatchObject({ status: 404, headers: { 'cache-control': 'no-store' } });
    vi.stubGlobal('fetch', async () => new Response('x', { headers: { 'content-length': String(26 * 1024 * 1024) } }));
    expect((await ask({ file: 'a.zip' })).status).toBe(502);
    vi.stubGlobal('fetch', async () => { throw new Error('offline'); });
    expect((await ask({ file: 'a.zip' })).status).toBe(502);
  });
});
