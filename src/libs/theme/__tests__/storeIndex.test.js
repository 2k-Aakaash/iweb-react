import { afterEach, describe, expect, it, vi } from 'vitest';
import { StoreError, installFromStore, updatesFor, validateIndex } from '../storeIndex.js';
import { installTheme } from '../engine.js';

vi.mock('../engine.js', () => ({ BUILT_IN_THEME: 'iweb', installTheme: vi.fn(async (_, { expect: e }) => e) }));

const sha = 'a'.repeat(64);
const entry = (over = {}) => ({
  id: 'paper-ink', name: 'Paper & Ink', version: '1.2.0', author: 'Someone', sha256: sha,
  zip: 'paper-ink-1.2.0.zip', previews: ['paper-ink-1.png'], appearance: 'dark', size: 1000, ...over,
});
const assets = new Set(['index.json', 'paper-ink-1.2.0.zip', 'paper-ink-1.png', 'other-1.0.0.zip']);

describe('validateIndex', () => {
  it('keeps complete entries and cleans their text', () => {
    const { themes } = validateIndex({ format: 1, themes: [entry({ name: '<i>Paper</i>', tags: ['warm', 'serif'] })] }, assets);
    expect(themes).toHaveLength(1);
    expect(themes[0]).toMatchObject({ id: 'paper-ink', name: 'iPaper/i', version: '1.2.0', previews: ['paper-ink-1.png'], tags: ['warm', 'serif'] });
  });

  it('drops entries that are incomplete, unsafe or point at missing assets', () => {
    const bad = [
      entry({ id: 'Bad Id' }),
      entry({ id: 'iweb' }),
      entry({ id: 'v1', version: '1.0' }),
      entry({ id: 'v2', sha256: 'nope' }),
      entry({ id: 'v3', zip: 'missing.zip' }),
      entry({ id: 'v4', zip: '../evil.zip' }),
      entry({ id: 'v5', name: '' }),
      entry(), // kept
      entry(), // a duplicate id
    ];
    const { themes } = validateIndex({ format: 1, themes: bad }, assets);
    expect(themes.map((t) => t.id)).toEqual(['paper-ink']);
  });

  it('drops preview names that are not assets', () => {
    const { themes } = validateIndex({ format: 1, themes: [entry({ previews: ['paper-ink-1.png', 'https://evil.test/x.png', 'nope.png'] })] }, assets);
    expect(themes[0].previews).toEqual(['paper-ink-1.png']);
  });

  it('refuses a catalogue in another format', () => {
    expect(() => validateIndex({ format: 2, themes: [] }, assets)).toThrow(StoreError);
    expect(() => validateIndex(null, assets)).toThrow(StoreError);
  });
});

describe('updatesFor', () => {
  it('lists store themes newer than the installed ones', () => {
    const store = { themes: [entry(), entry({ id: 'other', version: '1.0.0', zip: 'other-1.0.0.zip' })] };
    const installed = [{ id: 'paper-ink', version: '1.1.9' }, { id: 'other', version: '1.0.0' }];
    expect(updatesFor(store, installed).map((t) => t.id)).toEqual(['paper-ink']);
    expect(updatesFor(null, installed)).toEqual([]);
  });
});

describe('installFromStore', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    installTheme.mockClear();
  });

  const asset = (name, n) => ({ name, size: 4, url: `https://api.test/${n}`, browser_download_url: `https://dl.test/${name}` });
  const saved = () => ({ themes: [entry()], assets: { 'paper-ink-1.2.0.zip': { url: 'https://dl.test/paper-ink-1.2.0.zip', apiUrl: 'https://api.test/1', size: 4 } } });
  // The store as it is now: `themes` listed, `files` there to download.
  const online = (themes, files) => {
    const calls = [];
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      calls.push(url);
      if (url.includes('/releases/tags/')) return Response.json({ assets: [asset('index.json', 9), ...files] });
      if (url.endsWith('/index.json')) return Response.json({ format: 1, themes });
      return files.some((f) => f.browser_download_url === url) ? new Response('zip!') : new Response('', { status: 404 });
    }));
    return calls;
  };

  it('installs what the catalogue names, and reports progress', async () => {
    const calls = online([entry()], [asset('paper-ink-1.2.0.zip', 1)]);
    const onProgress = vi.fn();
    await expect(installFromStore(saved(), entry(), { onProgress })).resolves.toEqual({ id: 'paper-ink', version: '1.2.0' });
    expect(calls).toEqual(['https://dl.test/paper-ink-1.2.0.zip']);
    expect(onProgress).toHaveBeenLastCalledWith(1);
  });

  it('installs the new version when a saved catalogue names a download that was replaced', async () => {
    online([entry({ version: '1.3.0', zip: 'paper-ink-1.3.0.zip' })], [asset('paper-ink-1.3.0.zip', 2)]);
    await expect(installFromStore(saved(), entry())).resolves.toEqual({ id: 'paper-ink', version: '1.3.0' });
    expect(installTheme).toHaveBeenCalledTimes(1);
  });

  it('asks iWeb\'s server on the website, where GitHub can\'t be read', async () => {
    vi.stubGlobal('location', new URL('https://iweb.test/'));
    const fetch = vi.fn(async () => new Response('zip!'));
    vi.stubGlobal('fetch', fetch);
    await installFromStore(saved(), entry());
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['https://iweb.test/api/themes?file=paper-ink-1.2.0.zip&v=1']);
  });

  it('says so when the theme has left the store', async () => {
    online([], []);
    await expect(installFromStore(saved(), entry())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('gives up when the current download is missing too', async () => {
    const calls = [];
    vi.stubGlobal('fetch', async (url) => {
      calls.push(url);
      if (url.includes('/releases/tags/')) return Response.json({ assets: [asset('index.json', 9), asset('paper-ink-1.3.0.zip', 2)] });
      if (url.endsWith('/index.json')) return Response.json({ format: 1, themes: [entry({ version: '1.3.0', zip: 'paper-ink-1.3.0.zip' })] });
      return new Response('', { status: 404 });
    });
    await expect(installFromStore(saved(), entry())).rejects.toMatchObject({ code: 'GONE' });
    expect(calls.filter((u) => u.includes('/releases/tags/'))).toHaveLength(1);
    expect(installTheme).not.toHaveBeenCalled();
  });
});
