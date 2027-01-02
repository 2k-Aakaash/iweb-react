// The start-up reveal, like logging in on macOS 26: the desktop appears from behind a dark,
// blurred veil (#boot-veil in index.html, styled there so it covers the very first frame)
// that fades away quickly: the whole reveal takes about 0.3 s. While it's up, the page settles behind it: React's first render,
// the wallpaper, the glass, so none of that loading shows.
//
// The veil lifts once the app has rendered ('app'), the wallpaper is painted ('wallpaper') and
// the glass of the surfaces on screen at start (the Dock, the search bar, the menu bar) has
// rendered ('glass') and the theme in use is applied with its fonts and pictures ready ('theme',
// libs/theme/engine.js), plus two frames; so the desktop is revealed with its glass and theme already in
// place. It never waits longer than CAP_MS, so a slow wallpaper, storage or GPU can't hold up
// the desktop.

const CAP_MS = 600; // after the app's code starts
const pending = new Set(['app', 'wallpaper', 'glass', 'theme']);
let revealed = false;
const later = []; // work for after the reveal (afterReveal)

const whenIdle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 200));

function reveal() {
  if (revealed) return;
  revealed = true;
  later.splice(0).forEach(whenIdle);
  const veil = document.getElementById('boot-veil');
  if (!veil) return;
  veil.classList.add('is-gone');
  // Gone from the page once faded, so its blur costs nothing afterwards.
  const remove = () => veil.remove();
  veil.addEventListener('transitionend', remove, { once: true });
  setTimeout(remove, 500);
}

/** Has the start-up veil lifted (or begun to)? */
export const bootRevealed = () => revealed;

/** Runs `fn` once the desktop is shown and the browser is idle: what the first screen doesn't need. */
export function afterReveal(fn) {
  if (revealed) whenIdle(fn);
  else later.push(fn);
}

/** A part of the start-up is ready ('app', 'wallpaper', 'glass', 'theme'); the last one lifts the veil. */
export function markBootReady(part) {
  if (revealed || !pending.delete(part) || pending.size) return;
  // Two frames for the glass surfaces to measure and paint behind the veil.
  requestAnimationFrame(() => requestAnimationFrame(reveal));
}

const start = typeof performance !== 'undefined' ? performance.now() : 0;
let capTimer = typeof window !== 'undefined' ? setTimeout(reveal, CAP_MS) : 0;

/** Lets the veil wait up to `ms` after start instead (a theme loading its fonts). */
export function extendBootCap(ms) {
  if (revealed || typeof window === 'undefined') return;
  clearTimeout(capTimer);
  capTimer = setTimeout(reveal, Math.max(0, Math.max(ms, CAP_MS) - (performance.now() - start)));
}
