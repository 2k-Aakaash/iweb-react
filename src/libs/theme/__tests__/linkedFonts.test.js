import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLinkedFonts, fontType, linkedFontUrl, missingLinkedFonts } from '../linkedFonts.js';
import { validateManifest, validateTokens } from '../format.js';

const CDN = 'https://fonts.cdnfonts.com/s/1/a.woff';
const WOFF = new TextEncoder().encode('wOFF and the rest');
const base = { format: 1, id: 'x1', name: 'X', version: '1.0.0', author: 'A' };

afterEach(() => vi.unstubAllGlobals());

describe('linkedFontUrl', () => {
  it('takes https font files on the font hosts, with a query', () => {
    expect(linkedFontUrl(CDN)).toBe(CDN);
    expect(linkedFontUrl('https://ik.imagekit.io/me/fonts/a b.woff2?updatedAt=1')).toBe('https://ik.imagekit.io/me/fonts/a%20b.woff2?updatedAt=1');
  });

  it('refuses everything else', () => {
    for (const bad of [
      'http://fonts.cdnfonts.com/a.woff', 'https://evil.test/a.woff', 'https://fonts.cdnfonts.com.evil.test/a.woff',
      'https://user:pw@ik.imagekit.io/a.woff', 'https://ik.imagekit.io:8443/a.woff', 'https://ik.imagekit.io/a.js',
      'https://ik.imagekit.io/a?b=.woff', 'data:font/woff;base64,AA', 'a.woff', '', null, 5,
    ]) expect(linkedFontUrl(bad), String(bad)).toBeNull();
  });
});

describe('fontType', () => {
  it('goes by the first bytes', () => {
    expect(fontType(WOFF)).toBe('font/woff');
    expect(fontType(new Uint8Array([0, 1, 0, 0, 9]))).toBe('font/ttf');
    expect(fontType(new TextEncoder().encode('<!doctype html>'))).toBeNull();
  });
});

describe('fetchLinkedFonts', () => {
  const manifest = { fonts: [{ family: 'A', url: CDN }, { family: 'B', src: 'b.woff2' }] };

  it('downloads a font once, without cookies or a referrer', async () => {
    const fetch = vi.fn(async () => new Response(WOFF));
    vi.stubGlobal('fetch', fetch);
    const first = await fetchLinkedFonts(manifest);
    expect(first[CDN].type).toBe('font/woff');
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
    expect(await fetchLinkedFonts(manifest, first)).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('leaves out one that fails, is not a font or is too large, and says so', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const answer of [
      () => Promise.reject(new TypeError('offline')),
      async () => new Response('no', { status: 404 }),
      async () => new Response('<!doctype html>'),
      async () => new Response(WOFF, { headers: { 'content-length': String(3 * 1024 * 1024) } }),
    ]) {
      vi.stubGlobal('fetch', vi.fn(answer));
      const linked = await fetchLinkedFonts(manifest);
      expect(linked).toEqual({});
      expect(missingLinkedFonts({ manifest, linked })).toBe(true);
    }
    expect(missingLinkedFonts({ manifest, linked: { [CDN]: new Blob([]) } })).toBe(false);
    expect(missingLinkedFonts({ manifest: { fonts: [{ src: 'b.woff2' }] } })).toBe(false); // installed by an older iWeb
  });
});

describe('in a package', () => {
  it('a font is a file or a link, not both', () => {
    const m = validateManifest({ ...base, fonts: [{ family: 'A', url: CDN, weight: '400 900' }] }, () => false);
    expect(m.fonts).toEqual([{ family: 'A', url: CDN, weight: '400 900', style: 'normal' }]);
    expect(() => validateManifest({ ...base, fonts: [{ family: 'A', url: CDN, src: 'a.woff' }] })).toThrow(/both/);
    expect(() => validateManifest({ ...base, fonts: [{ family: 'A', url: 'https://evil.test/a.woff' }] })).toThrow(/https link/);
  });

  it('takes several wallpapers, the first by default, and key prompts', () => {
    const has = (p) => p.startsWith('w/');
    const t = validateTokens({ wallpapers: [{ src: 'w/a.jpg', name: 'A' }, { src: 'w/b.jpg', name: 'B' }], keyPrompts: true }, has);
    expect(t).toMatchObject({ wallpaper: 'w/a.jpg', wallpapers: [{ src: 'w/a.jpg', name: 'A' }, { src: 'w/b.jpg', name: 'B' }], keyPrompts: true });
    expect(validateTokens({ wallpaper: 'w/a.jpg' }, has)).toMatchObject({ wallpaper: 'w/a.jpg', wallpapers: [], keyPrompts: false });
    expect(() => validateTokens({ wallpapers: [{ src: 'x/a.jpg', name: 'A' }] }, has)).toThrow(/wallpaper/);
    expect(() => validateTokens({ wallpapers: [{ src: 'w/a.jpg' }] }, has)).toThrow(/name/);
    expect(() => validateTokens({ keyPrompts: 'yes' })).toThrow(/keyPrompts/);
  });
});
