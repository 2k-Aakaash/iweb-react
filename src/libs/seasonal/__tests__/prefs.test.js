import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { _resetIwebDBConnection } from '../../wallpaper/db.js';

class MemoryStorage {
  constructor() {
    this.map = new Map();
  }
  getItem(k) {
    return this.map.has(String(k)) ? this.map.get(String(k)) : null;
  }
  setItem(k, v) {
    this.map.set(String(k), String(v));
  }
  removeItem(k) {
    this.map.delete(String(k));
  }
  clear() {
    this.map.clear();
  }
}
Object.defineProperty(globalThis, 'localStorage', { value: new MemoryStorage(), configurable: true, writable: true });

const { MIGRATIONS, SEASONAL_DEFAULTS, SEASONAL_VERSION, normalizeSeasonal, seasonalPref, setExperience, setSeasonal } = await import('../prefs.js');
const { allPrefs } = await import('../../prefs/storedPref.js');

describe('Seasonal settings', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    _resetIwebDBConnection();
    localStorage.clear();
    seasonalPref._reset();
  });

  it('start from the defaults when nothing is saved (missing)', async () => {
    expect(seasonalPref.get()).toEqual(normalizeSeasonal(SEASONAL_DEFAULTS));
    expect(seasonalPref.get()).toMatchObject({ v: SEASONAL_VERSION, mode: 'auto', region: 'auto', animations: true, quality: 'auto' });
    await seasonalPref.load();
    expect(await seasonalPref.getStored()).toEqual(seasonalPref.get()); // and saved, from then on
  });

  it('come back after a reload, from iWebDB', async () => {
    await setSeasonal({ mode: 'manual', manual: 'winter-wonderland', quality: 'low' });
    await setExperience('christmas', { enabled: false, lights: 'warm' });
    localStorage.clear(); // the first-frame copy gone: iWebDB still has them
    seasonalPref._reset();
    expect(seasonalPref.get().mode).toBe('auto');
    await seasonalPref.load();
    expect(seasonalPref.get()).toMatchObject({ mode: 'manual', manual: 'winter-wonderland', quality: 'low' });
    expect(seasonalPref.get().experiences.christmas).toEqual({ enabled: false, lights: 'warm' });
  });

  it('show the copy on the first frame, before iWebDB answers', async () => {
    await setSeasonal({ mode: 'off' });
    seasonalPref._reset();
    expect(seasonalPref.get().mode).toBe('off');
  });

  it('keep each good field of broken settings, and default the rest (invalid)', () => {
    expect(normalizeSeasonal(null)).toBeNull();
    expect(normalizeSeasonal('auto')).toBeNull();
    const s = normalizeSeasonal({
      mode: 'party',
      manual: 'Not An Id',
      region: 'mars!',
      animations: 'yes',
      interactions: false,
      soundscapes: 0,
      island: 'sometimes',
      quality: 'max',
      experiences: { christmas: { enabled: false, lights: 'warm', script: () => 1, nested: { a: 1 } }, 'BAD ID': { on: true }, 'winter-wonderland': 'on' },
      snoozed: { christmas: '2026-12-15', other: '2026-02-30', 'BAD ID': '2026-12-15' },
    });
    expect(s).toEqual({
      v: SEASONAL_VERSION,
      mode: 'auto',
      manual: 'christmas',
      region: 'auto',
      animations: true,
      interactions: false,
      soundscapes: true,
      island: true,
      quality: 'auto',
      experiences: { christmas: { enabled: false, lights: 'warm' } },
      snoozed: { christmas: '2026-12-15' },
    });
  });

  it('take no more than they should from anywhere (a hand-edited backup)', () => {
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`exp-${i}`, { on: true }]));
    expect(Object.keys(normalizeSeasonal({ experiences: many }).experiences)).toHaveLength(32);
    const own = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${i}`, i]));
    expect(Object.keys(normalizeSeasonal({ experiences: { christmas: own } }).experiences.christmas)).toHaveLength(16);
    expect(normalizeSeasonal({ experiences: { christmas: { note: 'x'.repeat(41) } } }).experiences.christmas).toEqual({});
  });

  it('bring an old version up to date (old schema), and keep what a newer one has that this one knows', () => {
    expect(MIGRATIONS[0]({ mode: 'off' })).toEqual({ mode: 'off', v: 1 });
    expect(normalizeSeasonal({ mode: 'manual', manual: 'christmas' })).toMatchObject({ v: 1, mode: 'manual', manual: 'christmas' });
    const fromTheFuture = normalizeSeasonal({ v: 7, mode: 'off', sparkle: 11, experiences: { christmas: { enabled: true } } });
    expect(fromTheFuture).toMatchObject({ v: SEASONAL_VERSION, mode: 'off', experiences: { christmas: { enabled: true } } });
    expect(fromTheFuture.sparkle).toBeUndefined();
  });

  it('replace a broken saved value with the defaults when loaded (invalid, stored)', async () => {
    const db = await (await import('../../wallpaper/db.js')).openIwebDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('wallpaper_meta', 'readwrite');
      tx.objectStore('wallpaper_meta').put({ key: 'seasonal_settings', value: 'corrupt' });
      tx.oncomplete = resolve;
      tx.onerror = reject;
    });
    seasonalPref._reset();
    await seasonalPref.load();
    expect(seasonalPref.get()).toEqual(normalizeSeasonal(SEASONAL_DEFAULTS));
  });

  it('per-experience settings change one experience and leave the rest (overrides)', async () => {
    await setExperience('christmas', { lights: 'off' });
    await setExperience('christmas', { enabled: false });
    await setExperience('winter-wonderland', { on: true });
    expect(seasonalPref.get().experiences).toEqual({ christmas: { lights: 'off', enabled: false }, 'winter-wonderland': { on: true } });
    await setSeasonal({ mode: 'off' });
    expect(seasonalPref.get().experiences.christmas.enabled).toBe(false);
  });

  it('survive a failed write: the setting holds for the session, nothing is thrown, and the next change saves it all (failed write)', async () => {
    await seasonalPref.load();
    const { put } = IDBObjectStore.prototype;
    const { warn } = console;
    const warnings = [];
    console.warn = (...args) => warnings.push(args.join(' '));
    IDBObjectStore.prototype.put = function failingPut() {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
    try {
      await expect(setSeasonal({ mode: 'off' })).resolves.toBeUndefined();
      expect(seasonalPref.get().mode).toBe('off'); // in effect now
      expect(JSON.parse(localStorage.getItem('iweb:seasonal')).mode).toBe('off'); // and in its copy
      expect(warnings.some((w) => w.includes('seasonal_settings'))).toBe(true);
    } finally {
      IDBObjectStore.prototype.put = put;
      console.warn = warn;
    }
    await setSeasonal({ animations: false });
    expect(await seasonalPref.getStored()).toMatchObject({ mode: 'off', animations: false });
  });

  it('are in backups', () => {
    expect(allPrefs().get('seasonal_settings')).toBe(seasonalPref);
  });
});

describe('what carries over from the snow’s settings in 3.5', () => {
  const winter = (over = {}) => ({ enabled: true, quality: 'auto', island: true, ...over });
  const current = { quality: 'auto', island: true };

  it('brings a quality and a hidden island across, the first time only', async () => {
    const { carriedOver } = await import('../index.js');
    expect(carriedOver({ mirror: null, stored: null, winter: winter({ quality: 'low', island: false }), current })).toEqual({ quality: 'low', island: false });
    expect(carriedOver({ mirror: null, stored: null, winter: winter(), current })).toEqual({});
    // Seasons already saved: what's there is the user's.
    const saved = { ...current, quality: 'high', island: true };
    expect(carriedOver({ mirror: saved, stored: saved, winter: winter({ quality: 'low', island: false }), current: saved })).toEqual({});
    expect(carriedOver({ mirror: null, stored: saved, winter: winter({ quality: 'low', island: false }), current: saved })).toEqual({});
    // Saved, but only as the defaults (reading a setting saves them), and never changed: not the user's.
    expect(carriedOver({ mirror: null, stored: normalizeSeasonal(SEASONAL_DEFAULTS), winter: winter({ quality: 'low', island: false }), current })).toEqual({ quality: 'low', island: false });
  });

  it('carries over even when the Dynamic Island has read (and so saved) the Seasons settings first', async () => {
    globalThis.indexedDB = new IDBFactory();
    _resetIwebDBConnection();
    localStorage.clear();
    seasonalPref._reset();
    const { carryOver } = await import('../index.js');
    const { setWinter, winterPref } = await import('../../winter/prefs.js');
    winterPref._reset();
    await setWinter({ island: false, quality: 'low' }); // 3.5's snow settings
    // The page mounts: the island subscribes to the Seasons settings, which saves their defaults.
    const stop = seasonalPref.subscribe(() => {});
    await seasonalPref.load();
    expect(await seasonalPref.getStored()).toEqual(normalizeSeasonal(SEASONAL_DEFAULTS));
    expect(localStorage.getItem('iweb:seasonal')).toBeNull();
    // Then the engine starts, once the page is idle.
    await carryOver(null);
    expect(seasonalPref.get()).toMatchObject({ island: false, quality: 'low' });
    expect(await seasonalPref.getStored()).toMatchObject({ island: false, quality: 'low' });
    // Carried once, it's the user's: the next start leaves it, whatever the snow's settings say.
    await setWinter({ quality: 'high', island: true });
    await carryOver(JSON.parse(localStorage.getItem('iweb:seasonal')));
    expect(seasonalPref.get()).toMatchObject({ island: false, quality: 'low' });
    stop();
  });

  it('fills in the island for anyone whose Seasons settings predate it', async () => {
    const { carriedOver } = await import('../index.js');
    const early = { mode: 'automatic', quality: 'high' }; // saved by a 3.6 preview, before the island moved
    expect(carriedOver({ mirror: early, stored: { ...early, island: true }, winter: winter({ quality: 'low', island: false }), current: { ...early, island: true } })).toEqual({ island: false });
    expect(carriedOver({ mirror: early, stored: { ...early, island: true }, winter: winter({ island: true }), current: { ...early, island: true } })).toEqual({});
  });
});
