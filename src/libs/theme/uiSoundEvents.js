// What the user does, as interface sounds (sounds.js): heard once here for the whole page, so
// menus, lists and buttons need nothing of their own. Pointing makes a sound only in menus and
// lists, never on the desktop, the Dock or a page's content. An element with
// data-ui-sound="none" is left out.
import { noteInput, playUiSound, themedSounds } from './sounds.js';

const MENU = '[role="menu"]';
// Lists you go through.
const ITEMS = [
  `${MENU} button`, '[role^="menuitem"]', '.mb-title', // menus
  '.search-result-row', '.sp-cc-card', '.search-tab-trigger', '.al-item', // Spotlight, Apps
  '.settings-sidebar-item', '.nav-item', '.playlist-item', '.ntn-item', '.nsb-row-main', // sidebars
  '.wg-list-item', '.mk-row-main', '.ts-nav-item',
].join(',');
const PRESSABLE = 'button, a[href], select, summary, [role="button"], [role^="menuitem"], [role="tab"], [role="radio"], [role="option"], [role="switch"], .search-result-row';
// Buttons that are switches. (Others with aria-pressed choose one of several.)
const SWITCH = '[role="switch"], [role="menuitemcheckbox"], [data-iw="control-center"] [aria-pressed]';
// Where the arrow keys move a selection.
const ARROWS = `${MENU}, [data-iw="spotlight"], [data-iw="apps"], [role="listbox"], [role="radiogroup"], [role="tablist"]`;

const silent = (el) => el.closest('[data-ui-sound="none"], :disabled, [aria-disabled="true"]');
const isCheckbox = (el) => el instanceof HTMLInputElement && el.type === 'checkbox';
const isOn = (el) => (el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed')) === 'true';

/** Listens for as long as a theme with sounds is in use. */
export function startUiSounds() {
  let hovered = null;
  let at = null; // where the pointer last was: an item that appears under it wasn't pointed at

  const onPointerDown = (e) => {
    noteInput();
    at = `${e.clientX},${e.clientY}`;
    // A press outside an open menu closes it.
    if (document.querySelector(MENU) && !e.target.closest?.(`${MENU}, [data-iw="menubar"]`)) playUiSound('back');
  };

  const onPointerOver = (e) => {
    if (e.pointerType !== 'mouse') return;
    const here = `${e.clientX},${e.clientY}`;
    const moved = here !== at;
    at = here;
    const item = e.target.closest?.(ITEMS) || null;
    if (item === hovered) return;
    hovered = item;
    if (item && moved && !silent(item)) playUiSound('move');
  };

  const onClick = (e) => {
    const el = e.target.closest?.(PRESSABLE);
    if (!el || isCheckbox(e.target) || silent(el)) return;
    if (el.matches(SWITCH)) playUiSound(isOn(el) ? 'switchOff' : 'switchOn'); // before it changes
    else playUiSound('select');
  };

  const onChange = (e) => {
    if (silent(e.target)) return;
    if (isCheckbox(e.target)) playUiSound(e.target.checked ? 'switchOn' : 'switchOff');
    else if (e.target instanceof HTMLSelectElement) playUiSound('select');
  };

  const onKeyDown = (e) => {
    noteInput();
    if (e.key === 'Escape') {
      if (document.querySelector(MENU) || document.documentElement.dataset.iwStage !== 'desktop') playUiSound('back');
      return;
    }
    const arrow = /^Arrow/.test(e.key);
    if (!arrow && e.key !== 'Enter') return;
    const where = document.querySelector(MENU) || document.activeElement?.closest(ARROWS);
    if (!where) return;
    // In Spotlight's field, left and right move the cursor.
    if (arrow && where.matches('[data-iw="spotlight"]') && !/Up|Down/.test(e.key)) return;
    if (arrow) playUiSound('move');
    else if (where.matches(`${MENU}, [data-iw="spotlight"], [data-iw="apps"]`)) playUiSound('select');
  };

  const heard = [['pointerdown', onPointerDown], ['pointerover', onPointerOver], ['click', onClick], ['change', onChange], ['keydown', onKeyDown]];
  let on = false;
  const sync = () => {
    const wanted = Object.keys(themedSounds.all()).length > 0;
    if (wanted === on) return;
    on = wanted;
    // On window, capturing: before anything on the page can stop the event.
    for (const [type, listener] of heard) window[on ? 'addEventListener' : 'removeEventListener'](type, listener, { capture: true, passive: true });
  };
  sync();
  return themedSounds.subscribe(sync);
}
