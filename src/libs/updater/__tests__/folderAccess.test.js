import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// iWebDB stand-in: the updater keeps the folder handle in the META store.
const meta = new Map();
vi.mock('../../wallpaper/db', () => ({
  STORES: { META: 'wallpaper_meta' },
  openIwebDB: async () => ({
    transaction: () => ({
      objectStore: () => ({
        get: (key) => ({ result: meta.has(key) ? { key, value: meta.get(key) } : undefined }),
        put: (row) => { meta.set(row.key, row.value); return { result: row.key }; },
      }),
    }),
  }),
  reqToPromise: async (req) => req.result,
}));

function handle({ permission = 'prompt', answer = 'granted', throws = null } = {}) {
  const manifest = JSON.stringify({ name: 'iWeb React', chrome_url_overrides: { newtab: 'index.html' } });
  return {
    name: 'iWeb',
    permission,
    queryPermission: vi.fn(async function query() { return this.permission; }),
    requestPermission: vi.fn(async function request() {
      if (throws) throw Object.assign(new Error('no'), { name: throws });
      this.permission = answer;
      return answer;
    }),
    getFileHandle: async () => ({ getFile: async () => ({ text: async () => manifest }) }),
  };
}

async function load() {
  vi.resetModules();
  vi.stubEnv('VITE_IWEB_RELEASE_TAG', 'v3.4');
  return import('../updater.js');
}

beforeEach(() => {
  meta.clear();
  vi.stubGlobal('chrome', { runtime: { id: 'x', getManifest: () => ({ name: 'iWeb React' }) } });
  vi.stubGlobal('location', { protocol: 'chrome-extension:' });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('folder access', () => {
  it('reports the remembered folder and whether it may be written', async () => {
    const { getFolderAccess } = await load();
    expect(await getFolderAccess()).toBeNull();
    meta.set('extension_folder_handle', handle({ permission: 'granted' }));
    const again = await load();
    expect(await again.getFolderAccess()).toEqual({ name: 'iWeb', access: 'granted' });
  });

  it('asks Chrome for access from a click', async () => {
    const h = handle();
    meta.set('extension_folder_handle', h);
    const { requestFolderAccess, getFolderAccess } = await load();
    expect(await requestFolderAccess()).toBe('granted');
    expect(h.requestPermission).toHaveBeenCalledWith({ mode: 'readwrite' });
    expect((await getFolderAccess()).access).toBe('granted');
  });

  it('says what to do when access is refused or the prompt can’t show', async () => {
    meta.set('extension_folder_handle', handle({ answer: 'denied' }));
    let mod = await load();
    await expect(mod.requestFolderAccess()).rejects.toMatchObject({ code: 'PERMISSION' });
    meta.set('extension_folder_handle', handle({ throws: 'SecurityError' }));
    mod = await load();
    await expect(mod.requestFolderAccess()).rejects.toThrow(/Allow Access/);
  });

  it('stops an update without access instead of waiting on a prompt that can’t show', async () => {
    const h = handle();
    meta.set('extension_folder_handle', h);
    vi.stubGlobal('navigator', { userActivation: { isActive: false } });
    const { applyUpdate } = await load();
    const latest = { zipUrl: 'https://github.com/x/iWeb.Extension.zip', shaUrl: 'https://github.com/x/iWeb.Extension.zip.sha256' };
    await expect(applyUpdate(latest)).rejects.toMatchObject({ code: 'PERMISSION' });
    expect(h.requestPermission).not.toHaveBeenCalled();
  });

  it('gives up on a download that stalls', async () => {
    vi.useFakeTimers();
    meta.set('extension_folder_handle', handle({ permission: 'granted' }));
    vi.stubGlobal('fetch', vi.fn((url, { signal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    })));
    const { applyUpdate } = await load();
    const run = applyUpdate({ zipUrl: 'https://github.com/x/iWeb.Extension.zip', shaUrl: 'https://github.com/x/s.sha256' });
    const result = expect(run).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(3 * 60 * 1000 + 10);
    await result;
  });
});
