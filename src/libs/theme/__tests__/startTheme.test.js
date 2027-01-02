// The start-up order (engine.js startTheme): the theme is in place before React draws, what
// the first screen doesn't need comes after the reveal, and nothing can keep the desktop away.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const record = {
  id: 'the-west',
  manifest: { name: 'The West', fonts: [{ family: 'West Text', src: 'fonts/a.woff2', weight: '400', style: 'normal' }], appearance: 'dark' },
  tokens: {
    tokens: { 'radius-window': '2px' },
    icons: { notes: 'icons/notes.svg', 'settings-general': 'icons/general.svg' },
    names: { notes: 'Journal' },
    sounds: { open: 'sounds/open.wav' },
    glassEffect: 'off',
    wallpapers: [{ src: 'wallpapers/a.jpg', name: 'A' }],
  },
  css: '[data-iw="dock"] { background: url("iwtheme:textures/ink.png"); }',
  files: Object.fromEntries(['fonts/a.woff2', 'icons/notes.svg', 'icons/general.svg', 'sounds/open.wav', 'wallpapers/a.jpg', 'previews/a.jpg', 'textures/ink.png'].map((p) => [p, { path: p }])),
};

let themes;
let decodes;
let revoked;
const element = () => ({ id: '', textContent: '', remove() { page.delete(this.id); } });
const page = new Map();

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  page.clear();
  revoked = [];
  decodes = [];
  const root = { dataset: {}, style: { setProperty() {}, removeProperty() {} } };
  vi.stubGlobal('localStorage', { getItem: (k) => (k === 'iweb:theme' ? JSON.stringify('the-west') : null), setItem() {} });
  vi.stubGlobal('window', { addEventListener() {} });
  vi.stubGlobal('document', {
    documentElement: root,
    fonts: new Set(),
    getElementById: (id) => page.get(id) || null,
    createElement: element,
    head: { append: (...els) => els.forEach((el) => page.set(el.id, el)), get children() { return [...page.values()]; } },
  });
  vi.stubGlobal('requestAnimationFrame', (fn) => setTimeout(fn, 16));
  vi.stubGlobal('MutationObserver', class { observe() {} });
  vi.stubGlobal('FontFace', class { load() { return Promise.resolve(this); } });
  vi.stubGlobal('Image', class { decode() { return new Promise((resolve) => decodes.push({ src: this.src, resolve })); } });
  vi.spyOn(URL, 'createObjectURL').mockImplementation((file) => `blob:${file.path}`);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => revoked.push(url));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  themes = { getTheme: vi.fn(async () => record), listThemes: vi.fn(async () => [record]), putTheme: vi.fn(), deleteTheme: vi.fn() };
  vi.doMock('../themeStore.js', () => themes);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const load = async () => ({
  engine: await import('../engine.js'),
  icons: await import('../icons.js'),
  names: await import('../names.js'),
  sounds: await import('../sounds.js'),
  pictures: await import('../pictures.js'),
  boot: await import('../../boot/bootReveal.js'),
});

describe('startTheme', () => {
  it('has the whole look in place when React may draw, before its pictures are decoded', async () => {
    const m = await load();
    await m.engine.startTheme();
    expect(document.documentElement.dataset.theme).toBe('the-west');
    expect(page.get('iweb-theme-tokens').textContent).toContain('--iw-radius-window: 2px');
    expect(page.get('iweb-theme-skin').textContent).toContain('url("blob:textures/ink.png")');
    expect(m.icons.themedIcons.get('notes')).toBe('blob:icons/notes.svg');
    expect(m.icons.themedGlass.get('off')).toBe(true);
    expect(m.names.appName('notes')).toBe('Journal');
    expect(decodes.map((d) => d.src)).toEqual(['blob:textures/ink.png', 'blob:icons/notes.svg']);
    expect(m.pictures.isPictureReady('blob:icons/notes.svg')).toBe(false);
  });

  it('lifts the veil only when the pictures are ready, then adds the sounds and pane icons', async () => {
    const m = await load();
    await m.engine.startTheme();
    ['app', 'wallpaper', 'glass'].forEach(m.boot.markBootReady);
    document.getElementById = (id) => page.get(id) || null; // no veil element here
    await vi.advanceTimersByTimeAsync(100);
    expect(m.boot.bootRevealed()).toBe(false);
    expect(m.sounds.themedSounds.get('open')).toBeUndefined();
    decodes.forEach((d) => d.resolve());
    await vi.advanceTimersByTimeAsync(40);
    expect(m.boot.bootRevealed()).toBe(true);
    expect(m.pictures.isPictureReady('blob:icons/notes.svg')).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(m.sounds.themedSounds.get('open')).toBe('blob:sounds/open.wav');
    expect(m.icons.themedIcons.get('settings-general')).toBe('blob:icons/general.svg');
  });

  it('never opens the wallpapers and previews, and lists the themes only after the reveal', async () => {
    const m = await load();
    await m.engine.startTheme();
    await vi.advanceTimersByTimeAsync(300);
    expect(themes.listThemes).not.toHaveBeenCalled();
    decodes.forEach((d) => d.resolve());
    await vi.advanceTimersByTimeAsync(3000);
    const opened = URL.createObjectURL.mock.calls.map(([file]) => file.path);
    expect(opened).not.toContain('wallpapers/a.jpg');
    expect(opened).not.toContain('previews/a.jpg');
    expect(new Set(opened).size).toBe(opened.length);
    expect(themes.listThemes).toHaveBeenCalledTimes(1);
  });

  it('a picture that never decodes cannot keep the desktop away', async () => {
    const m = await load();
    await m.engine.startTheme();
    ['app', 'wallpaper', 'glass'].forEach(m.boot.markBootReady);
    await vi.advanceTimersByTimeAsync(1100);
    expect(m.boot.bootRevealed()).toBe(true);
  });

  it('lets React draw when the theme is missing, unreadable, or storage does not answer', async () => {
    themes.getTheme.mockResolvedValueOnce(null);
    await (await load()).engine.startTheme();
    expect(document.documentElement.dataset.theme).toBe('iweb');

    vi.resetModules();
    themes.getTheme.mockRejectedValueOnce(new Error('blocked'));
    await (await load()).engine.startTheme();
    expect(document.documentElement.dataset.theme).toBe('iweb');

    vi.resetModules();
    let answer;
    themes.getTheme.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const { engine } = await load();
    let drew = false;
    engine.startTheme().then(() => { drew = true; });
    await vi.advanceTimersByTimeAsync(400);
    expect(drew).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(drew).toBe(true);
    // The theme still comes in once storage answers.
    answer(record);
    await vi.advanceTimersByTimeAsync(0);
    decodes.forEach((d) => d.resolve());
    await vi.advanceTimersByTimeAsync(0);
    expect(document.documentElement.dataset.theme).toBe('the-west');
    expect(page.has('iweb-theme-skin')).toBe(true);
  });

  it("waits for nothing with iWeb's own look", async () => {
    localStorage.getItem = () => null;
    const m = await load();
    expect(m.engine.startTheme()).toBe(null);
    expect(themes.getTheme).not.toHaveBeenCalled();
  });
});
