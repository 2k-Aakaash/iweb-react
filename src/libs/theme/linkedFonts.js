// Fonts a theme links to instead of packing (theme.json fonts[].url): for a font whose licence
// doesn't let a theme include the file. Only from the font hosts below. iWeb downloads one
// once, when the theme is installed, checks it's a font and keeps it with the theme, so
// nothing is fetched on a new tab and it works offline. If the download fails, the theme
// still installs, text uses the next font in its stack, and iWeb tries again at the next start.
export const FONT_HOSTS = Object.freeze(['fonts.cdnfonts.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'ik.imagekit.io']);
const FONT_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 8000;

/** The checked https URL of a font file on one of FONT_HOSTS, or null. */
export function linkedFontUrl(value) {
  if (typeof value !== 'string' || value.length > 300) return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const ok = url.protocol === 'https:' && !url.port && !url.username && !url.password
    && FONT_HOSTS.includes(url.hostname) && /\.(woff2|woff|ttf|otf)$/i.test(url.pathname);
  return ok ? url.href : null;
}

/** The font's type from its first bytes (not its name), or null when it isn't a font. */
export function fontType(bytes) {
  const tag = String.fromCharCode(...bytes.slice(0, 4));
  return { wOF2: 'font/woff2', wOFF: 'font/woff', OTTO: 'font/otf', true: 'font/ttf', '\0\x01\0\0': 'font/ttf' }[tag] || null;
}

async function download(url) {
  const res = await fetch(url, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error', // stays on the host that was checked
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get('content-length')) > FONT_BYTES) throw new Error('larger than 2 MB');
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > FONT_BYTES) throw new Error('larger than 2 MB');
  const type = fontType(bytes);
  if (!type) throw new Error('not a font file');
  return new Blob([bytes], { type });
}

/**
 * The linked fonts of a manifest as { url: Blob }: those in `have` are kept, the rest are
 * downloaded together. One that fails is left out.
 */
export async function fetchLinkedFonts(manifest, have = {}) {
  const urls = [...new Set(manifest.fonts.map((f) => f.url).filter(Boolean))];
  const got = await Promise.all(urls.map(async (url) => {
    if (have?.[url]) return [url, have[url]];
    try {
      return [url, await download(url)];
    } catch (err) {
      console.warn(`[theme] The font ${url} could not be downloaded:`, err?.message || err);
      return null;
    }
  }));
  return Object.fromEntries(got.filter(Boolean));
}

/** Whether a record still lacks a font its theme links to. */
export const missingLinkedFonts = (record) => record.manifest.fonts.some((f) => f.url && !record.linked?.[f.url]);
