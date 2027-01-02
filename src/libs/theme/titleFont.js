// The title font (tokens.json "titleFont"): a font of the user's own for a theme's titles, in
// place of the theme's. Only for themes that ask for it; they read it as
// var(--iw-font-title, <their font>). Chosen in Settings → Appearance → Theme from the fonts
// the user added (libs/fonts/customFonts.js), so it stays in this browser.
import { createStoredPref } from '../prefs/storedPref.js';

export const titleFontPref = createStoredPref({
  key: 'theme_title_font',
  mirrorKey: 'iweb:themeTitleFont',
  fallback: '', // the theme's own
  normalize: (v) => (typeof v === 'string' && /^(custom_[a-z0-9_]{0,200})?$/.test(v) ? v : null),
});

/** Keeps --iw-font-title on <html> in step with the choice. */
export function startTitleFont() {
  const apply = () => {
    const family = titleFontPref.get();
    const { style } = document.documentElement;
    if (family) style.setProperty('--iw-font-title', `"${family}"`);
    else style.removeProperty('--iw-font-title');
  };
  apply();
  return titleFontPref.subscribe(apply);
}
