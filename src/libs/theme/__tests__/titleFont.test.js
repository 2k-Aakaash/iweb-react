import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startTitleFont, titleFontPref } from '../titleFont.js';
import { validateTokens } from '../format.js';

const style = new Map();
beforeEach(() => {
  style.clear();
  vi.stubGlobal('document', { documentElement: { style: { setProperty: (k, v) => style.set(k, v), removeProperty: (k) => style.delete(k) } } });
});

describe('the title font', () => {
  it('follows the choice on <html>, and goes when the theme font is chosen again', () => {
    const stop = startTitleFont();
    expect(style.size).toBe(0);
    titleFontPref.set('custom_poster');
    expect(style.get('--iw-font-title')).toBe('"custom_poster"');
    titleFontPref.set('');
    expect(style.size).toBe(0);
    stop();
  });

  it('takes only the names iWeb gives added fonts', () => {
    titleFontPref.set('custom_poster');
    titleFontPref.set('x"; } body { display: none');
    expect(titleFontPref.get()).toBe('custom_poster');
    titleFontPref.set('');
  });

  it('is for themes that ask for it', () => {
    expect(validateTokens({ titleFont: true }).titleFont).toBe(true);
    expect(validateTokens({}).titleFont).toBe(false);
    expect(() => validateTokens({ titleFont: 'yes' })).toThrow(/titleFont/);
  });
});
