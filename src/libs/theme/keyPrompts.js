// Key prompts (tokens.json "keyPrompts"): a line at the bottom right naming the keys that
// work right now, for themes that want one. iWeb itself shows none. The setting is in
// Settings → Appearance → Theme, next to Theme sounds.
import { createStoredPref, toBoolean } from '../prefs/storedPref.js';

export const keyPromptsPref = createStoredPref({
  key: 'theme_key_prompts',
  mirrorKey: 'iweb:themeKeyPrompts',
  fallback: true,
  normalize: toBoolean,
});

// App windows that close (or step back) with Escape.
const ESCAPABLE = new Set(['settings', 'notes', 'news', 'markets', 'themes', 'atmosphere', 'frontier']);

const BACK = { id: 'back', label: 'Back', keys: ['Esc'] };
const PANELS = {
  spotlight: [{ id: 'select', label: 'Select', keys: ['↑', '↓'] }, { id: 'open', label: 'Open', keys: ['↵'] }, BACK],
  apps: [{ id: 'open', label: 'Open', keys: ['↵'] }, BACK],
  'edit-widgets': [{ ...BACK, label: 'Done' }],
  dialog: [BACK],
  'add-app': [BACK],
};

/**
 * The prompts for a stage (libs/window/stage.js), left to right: { id, label, keys }.
 * `name(app)` gives an app's name. Only keys that really work there are listed.
 */
export function promptsFor({ stage, id }, name = (app) => app) {
  if (stage === 'panel') return PANELS[id] || []; // Control and Notification Center sit there
  if (stage === 'window') return ESCAPABLE.has(id) ? [BACK] : [];
  return [
    { id: 'spotlight', label: name('spotlight'), keys: ['Ctrl', 'K'] },
    { id: 'apps', label: name('apps'), keys: ['F4'] },
  ];
}
