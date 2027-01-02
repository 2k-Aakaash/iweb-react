// Themes in use (docs/THEMES.md). The active theme is a stored setting (backed up, synced
// across tabs, readable on the first frame); its package lives in iWebDB (themeStore.js).
//
// Applying a theme, all from data:
//   <html data-theme="<id>">, the tokens and accent as a stylesheet, the checked skin.css with
//   its package files as blob: URLs, the fonts (loaded before the desktop is revealed), the
//   icons, app names and glass looks (libs/theme registries), and the appearance lock for a
//   theme made for Dark or Light only.
// At start-up the theme goes first: it's put in place before React draws the desktop (main.jsx),
// and the veil ('theme' in bootReveal.js) waits for its fonts, textures and app icons, so
// iWeb's own look is never drawn. What the first screen doesn't show (the sounds, the icons of
// the Settings panes, the list of installed themes) comes after the reveal; previews and
// wallpapers only when something asks for them.
import { useSyncExternalStore } from 'react';
import { createStoredPref } from '../prefs/storedPref.js';
import { afterReveal, extendBootCap, markBootReady } from '../boot/bootReveal.js';
import { setAppearanceLock } from '../appearance/appearance.js';
import { themedGlass, themedIcons, themedOptions } from './icons.js';
import { fetchLinkedFonts, missingLinkedFonts } from './linkedFonts.js';
import { themedNames } from './names.js';
import { forgetPictures, preparePictures, releasePictures, skinPictures } from './pictures.js';
import { resetSounds, themedSounds } from './sounds.js';
import { deleteTheme, getTheme, listThemes, putTheme } from './themeStore.js';
import { CURRENT_VERSION } from '../updater/updater.js';
import { addLocalRecord, findLocalByHash } from '../wallpaper/repository.js';
import { makeThumbnail, sha256Hex as blobHash } from '../wallpaper/imageLoader.js';
import { setActiveWallpaper } from '../wallpaper/settings.js';
import { broadcast } from '../wallpaper/sync.js';

export const BUILT_IN_THEME = 'iweb'; // also in format.js (kept apart: that one loads PostCSS)
const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
const FONT_WAIT_MS = 1500;
const FIRST_WAIT_MS = 500; // how long React waits for the theme's record (storage is slow or blocked)

export const activeThemePref = createStoredPref({
  key: 'theme_active',
  mirrorKey: 'iweb:theme',
  fallback: BUILT_IN_THEME,
  normalize: (v) => (typeof v === 'string' && ID.test(v) ? v : null),
});

// ---- State for the UI -----------------------------------------------------------------

let state = { installed: [], applied: BUILT_IN_THEME, missing: null, ready: false };
const listeners = new Set();
function setState(patch) {
  state = { ...state, ...patch };
  for (const cb of [...listeners]) cb();
}
let listed = false; // the installed themes are read after the reveal, or when first shown
const subscribe = (cb) => {
  listeners.add(cb);
  if (!listed) refreshList();
  return () => listeners.delete(cb);
};
/** { installed: [summary], applied: id, missing: id | null, ready } */
export const useThemes = () => useSyncExternalStore(subscribe, () => state, () => state);

/** What the UI shows of an installed theme (no files). */
export const summarize = (record) => ({
  id: record.id,
  ...record.manifest,
  source: record.source,
  sha256: record.sha256 || null,
  hasWallpaper: Boolean(record.tokens?.wallpaper),
  wallpapers: record.tokens?.wallpapers || [],
  hasKeyPrompts: Boolean(record.tokens?.keyPrompts),
  hasTitleFont: Boolean(record.tokens?.titleFont),
  hasSounds: Object.keys(record.tokens?.sounds || {}).length > 0,
  removed: record.removed || [],
  installedAt: record.installedAt,
  updatedAt: record.updatedAt,
});

async function refreshList() {
  listed = true;
  const records = await listThemes().catch(() => []);
  setState({ installed: records.map(summarize).sort((a, b) => a.name.localeCompare(b.name)) });
  return records;
}

// ---- The stylesheet of a theme's tokens ------------------------------------------------

/**
 * The CSS for a theme's tokens and accent. The selectors outweigh tokens.css and accent.css
 * (including their Light and accent-colour rules), so the theme's values win.
 */
export function tokenCss(id, tokens) {
  const root = `:root[data-theme="${id}"][data-theme]`;
  const decls = (values, accent) => [
    ...Object.entries(values || {}).map(([k, v]) => `  --iw-${k}: ${v};`),
    ...(accent ? [`  --accent-rgb: ${accent};`] : []),
  ].join('\n');
  const dark = decls(tokens.tokens, tokens.accent);
  const light = decls(tokens.light, tokens.accentLight || tokens.accent);
  return [
    dark && `${root} {\n${dark}\n}`,
    light && `${root}[data-appearance="light"] {\n${light}\n}`,
  ].filter(Boolean).join('\n');
}

// ---- Applying -------------------------------------------------------------------------

let current = { id: BUILT_IN_THEME, urls: [], fonts: [] };
let applySeq = 0;

function styleEl(id) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('style');
    el.id = id;
    document.head.append(el);
  }
  keepLast();
  return el;
}

// The theme's styles stay the last in <head>: stylesheets that load later (a window's CSS
// arrives when it first opens) would otherwise win over the theme at equal specificity.
let headObserver = null;
function keepLast() {
  const order = () => {
    const tokens = document.getElementById('iweb-theme-tokens');
    const skin = document.getElementById('iweb-theme-skin');
    const ours = [tokens, skin].filter(Boolean);
    if (!ours.length) return;
    const tail = [...document.head.children].slice(-ours.length);
    if (ours.every((el, i) => tail[i] === el)) return;
    document.head.append(...ours);
  };
  order();
  if (headObserver) return;
  headObserver = new MutationObserver(order);
  headObserver.observe(document.head, { childList: true });
}

function teardown() {
  for (const url of current.urls) URL.revokeObjectURL(url);
  for (const face of current.fonts) document.fonts.delete(face);
  document.getElementById('iweb-theme-tokens')?.remove();
  document.getElementById('iweb-theme-skin')?.remove();
  themedIcons.set({});
  themedNames.set({});
  themedGlass.set({});
  themedSounds.set({});
  themedOptions.set({});
  resetSounds();
  forgetPictures(current.urls);
  setAppearanceLock(null);
  current = { id: BUILT_IN_THEME, urls: [], fonts: [] };
}

async function loadFonts(faces) {
  const loading = faces.map((face) => face.load().catch((err) => console.warn('[theme] A font could not load:', err)));
  await Promise.race([Promise.all(loading), new Promise((r) => setTimeout(r, FONT_WAIT_MS))]);
}

/**
 * Puts a theme record (or null: iWeb's own look) on the page.
 *
 * Switching themes prepares everything first, then swaps it in at once (no half-themed frame).
 * At start-up (`placed` given) there's nothing to swap from and the veil is up, so the look goes
 * in straight away, `placed` lets React draw with it, and the fonts and pictures load meanwhile.
 */
async function applyRecord(record, placed = null) {
  const seq = ++applySeq;
  const root = document.documentElement;
  if (!record) {
    teardown();
    root.dataset.theme = BUILT_IN_THEME;
    setState({ applied: BUILT_IN_THEME });
    return;
  }

  // Only the files in use get a URL, each once.
  const urls = {};
  const fileUrl = (path) => {
    if (!urls[path] && record.files?.[path]) urls[path] = URL.createObjectURL(record.files[path]);
    return urls[path];
  };
  const linked = {};
  for (const [link, blob] of Object.entries(record.linked || {})) linked[link] = URL.createObjectURL(blob);
  const fontUrl = (f) => (f.url ? linked[f.url] : fileUrl(f.src));
  const fonts = record.manifest.fonts
    .filter(fontUrl)
    .map((f) => new FontFace(f.family, `url("${fontUrl(f)}")`, { weight: f.weight, style: f.style }));
  const fileUrls = (paths, wanted = () => true) => {
    const out = {};
    for (const [key, path] of Object.entries(paths || {})) if (wanted(key) && fileUrl(path)) out[key] = urls[path];
    return out;
  };
  const isPane = (key) => key.startsWith('settings-');
  const icons = fileUrls(record.tokens.icons, (key) => !isPane(key));
  const skin = (record.css || '').replace(
    /url\("iwtheme:([^"]+)"\)/g,
    (_, path) => (fileUrl(path) ? `url("${urls[path]}")` : 'none'),
  );

  const ownUrls = () => [...Object.values(urls), ...Object.values(linked)];
  const prepare = () => {
    fonts.forEach((face) => document.fonts.add(face));
    return Promise.all([loadFonts(fonts), preparePictures([...skinPictures(record.css).map(fileUrl), ...Object.values(icons)].filter(Boolean))]);
  };
  const putOnPage = () => {
    current = { id: record.id, urls: ownUrls(), fonts };
    root.dataset.theme = record.id;
    styleEl('iweb-theme-tokens').textContent = tokenCss(record.id, record.tokens);
    styleEl('iweb-theme-skin').textContent = skin;
    themedIcons.set(icons);
    themedNames.set(record.tokens.names || {});
    themedGlass.set({ dark: record.tokens.glass || {}, light: record.tokens.glassLight || {}, off: record.tokens.glassEffect === 'off' });
    themedOptions.set({ keyPrompts: Boolean(record.tokens.keyPrompts) });
    setAppearanceLock(record.manifest.appearance === 'both' ? null : record.manifest.appearance);
  };
  // The rest: the icons of the Settings panes, and the sounds.
  const addRest = () => {
    if (seq !== applySeq) return; // another theme meanwhile
    themedIcons.set({ ...icons, ...fileUrls(record.tokens.icons, isPane) });
    themedSounds.set(fileUrls(record.tokens.sounds));
    current.urls = ownUrls();
    releasePictures();
  };

  if (placed) {
    putOnPage();
    setState({ applied: record.id });
    placed();
    await prepare();
    afterReveal(addRest);
    return;
  }

  await prepare();
  if (seq !== applySeq) {
    // A newer theme was chosen meanwhile.
    ownUrls().forEach((u) => URL.revokeObjectURL(u));
    forgetPictures(ownUrls());
    fonts.forEach((face) => document.fonts.delete(face));
    return;
  }
  teardown();
  putOnPage();
  addRest();
  setState({ applied: record.id });
}

/**
 * Applies the theme the setting names; falls back to iWeb's own if it isn't installed.
 * `placed`: at start-up, see applyRecord; gives the callback while React is still waiting.
 */
async function applyActive(placed = () => null) {
  const id = activeThemePref.get();
  if (id === BUILT_IN_THEME) {
    await applyRecord(null);
    setState({ missing: null });
    return;
  }
  const record = await getTheme(id).catch((err) => {
    console.warn('[theme] Could not read the theme:', err);
    return null;
  });
  if (activeThemePref.get() !== id) return; // changed meanwhile
  if (!record) {
    // Restored from a backup, or removed in another tab: iWeb's own look until it's installed.
    setState({ missing: id });
    await applyRecord(null);
    return;
  }
  setState({ missing: null });
  await applyRecord(record, placed());
  if (missingLinkedFonts(record)) retryLinkedFonts(record);
}

// A linked font that couldn't be downloaded when the theme was installed: tried once more
// each time iWeb starts, in the background.
const retried = new Set();
async function retryLinkedFonts(record) {
  const key = `${record.id}@${record.updatedAt}`;
  if (retried.has(key)) return;
  retried.add(key);
  const linked = await fetchLinkedFonts(record.manifest, record.linked);
  if (Object.keys(linked).length === Object.keys(record.linked || {}).length) return;
  const latest = await getTheme(record.id).catch(() => null);
  if (latest?.updatedAt !== record.updatedAt) return; // updated or removed meanwhile
  await putTheme({ ...latest, linked });
  if (activeThemePref.get() === record.id) await applyRecord({ ...latest, linked });
}

let started = false;
/**
 * At start: the theme before anything is drawn, then follows the setting. Returns null with
 * iWeb's own look, or a promise for when React can draw: once the theme is in place, or after
 * FIRST_WAIT_MS if its record hasn't come (it's then put in when it does). It never rejects.
 */
export function startTheme() {
  if (started) return null;
  started = true;
  const themed = activeThemePref.get() !== BUILT_IN_THEME;
  document.documentElement.dataset.theme = activeThemePref.get();
  // A theme's fonts and files take a moment to load: the veil may wait a little longer.
  if (themed) extendBootCap(FONT_WAIT_MS + 300);
  let waiting = themed;
  let draw = null;
  const first = themed ? new Promise((resolve) => {
    draw = () => {
      waiting = false;
      resolve();
    };
    setTimeout(draw, FIRST_WAIT_MS);
  }) : null;
  applyActive(() => (waiting ? draw : null))
    .catch((err) => console.warn('[theme] Could not apply the theme:', err))
    .finally(() => {
      draw?.(); // not installed, or unreadable: iWeb's own look
      markBootReady('theme');
      setState({ ready: true });
    });
  activeThemePref.subscribe(() => {
    applyActive().catch((err) => console.warn('[theme] Could not apply the theme:', err));
  });
  activeThemePref.load?.();
  afterReveal(() => {
    if (!listed) refreshList();
  });
  // Another tab installed or removed a theme.
  window.addEventListener('storage', (e) => {
    if (e.key === 'iweb:themesChanged') (listed ? refreshList() : Promise.resolve()).then(() => applyActive());
  });
  return first;
}

function announceChange() {
  try {
    localStorage.setItem('iweb:themesChanged', String(Date.now()));
  } catch {
    // Storage blocked: other tabs see it when reloaded.
  }
}

// ---- Installing -----------------------------------------------------------------------

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** The running iWeb's version ("3.2"), or null for a local build. */
const iwebVersion = () => (CURRENT_VERSION ? CURRENT_VERSION.slice(0, 3).join('.') : null);

/**
 * Installs (or updates) a theme from a zip: a File, Blob or ArrayBuffer. Checked completely
 * before anything is saved. `expectedSha256` (from the Theme Store) must match when given.
 * Resolves to the installed theme's summary; rejects with a ThemeError.
 */
export async function installTheme(data, { source = 'file', expectedSha256 = null, expect = null } = {}) {
  const [{ readThemePackage, ThemeError }, { default: JSZip }] = await Promise.all([import('./format.js'), import('jszip')]);
  const buffer = data instanceof ArrayBuffer ? data : await data.arrayBuffer();
  const sha256 = await sha256Hex(buffer);
  if (expectedSha256 && expectedSha256.toLowerCase() !== sha256) {
    throw new ThemeError('BAD_CHECKSUM', "The downloaded theme doesn't match the Theme Store's checksum, so it wasn't installed.");
  }
  const pkg = await readThemePackage(buffer, JSZip, { iwebVersion: iwebVersion() });
  // From the store: the package must be the theme and version its catalogue entry names.
  if (expect && (pkg.manifest.id !== expect.id || pkg.manifest.version !== expect.version)) {
    throw new ThemeError('MISMATCH', `The download is ${pkg.manifest.id} ${pkg.manifest.version}, not ${expect.id} ${expect.version}, so it wasn't installed.`);
  }
  const files = {};
  for (const [path, { type, bytes }] of Object.entries(pkg.files)) files[path] = new Blob([bytes], { type });
  const existing = await getTheme(pkg.manifest.id).catch(() => null);
  const now = Date.now();
  const record = {
    id: pkg.manifest.id,
    manifest: pkg.manifest,
    tokens: pkg.tokens,
    css: pkg.css,
    removed: pkg.removed,
    files,
    linked: await fetchLinkedFonts(pkg.manifest, existing?.linked),
    source,
    sha256,
    installedAt: existing?.installedAt || now,
    updatedAt: now,
  };
  await putTheme(record);
  await refreshList();
  announceChange();
  if (state.applied === record.id || state.missing === record.id) await applyActive();
  return summarize(record);
}

/** Uses an installed theme (or BUILT_IN_THEME). */
export function selectTheme(id) {
  activeThemePref.set(id);
}

/** Removes an installed theme; iWeb's own look comes back if it was in use. */
export async function uninstallTheme(id) {
  if (activeThemePref.get() === id) activeThemePref.set(BUILT_IN_THEME);
  await deleteTheme(id);
  await refreshList();
  announceChange();
}

/** The preview image of an installed theme as a blob: URL (the caller revokes it), or null. */
export async function themePreviewUrl(id) {
  const record = await getTheme(id).catch(() => null);
  const path = record?.manifest.previews?.[0];
  return path && record.files[path] ? URL.createObjectURL(record.files[path]) : null;
}

/** A small picture of each of a theme's wallpapers, as blob: URLs (the caller revokes them). */
export async function themeWallpaperUrls(id) {
  const record = await getTheme(id).catch(() => null);
  return Promise.all((record?.tokens?.wallpapers || []).map(async ({ src, name }) => {
    const blob = record.files[src];
    const thumb = blob && await makeThumbnail(blob).catch(() => null);
    return { src, name, url: blob ? URL.createObjectURL(thumb || blob) : null };
  }));
}

/**
 * Adds a theme's wallpaper (`src`: one of its list; the theme's first without it) to the
 * wallpaper library (once: matched by content) and shows it.
 * It's then an ordinary wallpaper: it stays if the theme is removed.
 */
export async function applyThemeWallpaper(id, src = null) {
  const record = await getTheme(id);
  const own = record?.tokens?.wallpapers?.find((w) => w.src === (src || record.tokens.wallpaper));
  const path = src ? own?.src : record?.tokens?.wallpaper;
  const blob = path && record.files[path];
  if (!blob) return false;
  const hash = await blobHash(blob);
  let localId = await findLocalByHash(hash); // the id of the same image, if it's there
  if (localId == null) {
    const thumb = await makeThumbnail(blob).catch(() => null);
    localId = await addLocalRecord({ blob, thumb, name: own ? `${record.manifest.name}: ${own.name}` : `${record.manifest.name} wallpaper`, type: blob.type, size: blob.size, hash });
    broadcast('library-changed');
  }
  setActiveWallpaper({ source: 'local', id: localId });
  return true;
}
