// Pointer input for the winter scene: mouse, trackpad, pen and touch (Pointer Events).
//
// The winter layers ignore the pointer, so nothing on the desktop changes: widgets, the Dock,
// the context menu, text fields all get their presses as before. A press is the scene's only
// when it lands on the empty desktop itself (the page's body), and even then only once it
// becomes a gesture:
//
//   on a snowball          drag it (a spring pulls it: heavy balls lag and sag), let go and it
//                          keeps its momentum; a click on a snowman pokes it
//   on the snowy ground    hold (or start dragging) to make a new snowball, then roll it
//   on the sky             drag back and let go to throw a snowball (a slingshot: the guide
//                          shows where it will land); Escape cancels
//
// Pointer moves anywhere are only watched (passive), for the flakes parting around the pointer
// and its breeze.
//
// `enabled()` says whether new gestures are taken at all (not while the snow is arriving or
// leaving: Seasonal Engine transitions); cancel() ends one in progress safely (a held
// snowball is let go where it is, an aim is dropped).

const HOLD_MS = 200;
const SLOP = 6; // px before a press becomes a drag
const AIM_SLOP = 12;

export function attachInteractions({ world, pointer, settings, scale, onChange, enabled = () => true }) {
  let press = null; // { id, x, y, t, kind: 'ball' | 'ground' | 'sky', ball, active }
  let holdTimer = 0;
  const api = { aim: null, detach, cancel: () => end(null, true) };

  const onDesktop = (e) => e.target === document.body || e.target === document.documentElement;

  function lockSelection(on) {
    document.body.style.userSelect = on ? 'none' : '';
    document.body.style.webkitUserSelect = on ? 'none' : '';
  }

  function capture(e) {
    try {
      document.body.setPointerCapture(e.pointerId);
    } catch {
      // Already released (the pointer left): nothing to hold.
    }
  }

  function begin(e) {
    if (!press || press.active) return;
    const s = settings();
    press.active = true;
    lockSelection(true);
    capture(e);
    if (press.kind === 'ball') {
      world.grab(press.ball, e.clientX, e.clientY);
    } else if (press.kind === 'ground') {
      const b = world.addBall(press.x);
      if (!b) {
        press.active = false;
        lockSelection(false);
        return;
      }
      world.grab(b, e.clientX, e.clientY);
    } else if (press.kind === 'sky' && s.throwing) {
      api.aim = { x: press.x, y: press.y, vx: 0, vy: 0 };
    }
    onChange();
  }

  function onDown(e) {
    if (e.button !== 0 || e.defaultPrevented || !onDesktop(e) || press || !enabled()) return;
    const s = settings();
    const x = e.clientX;
    const y = e.clientY;
    const k = scale();
    const ball = (s.rolling || s.snowman) && world.ballAt(x, y);
    let kind = null;
    if (ball) kind = 'ball';
    else if (s.rolling && y >= world.surface(x) - 26 * k) kind = 'ground';
    else if (s.throwing) kind = 'sky';
    if (!kind) return;
    press = { id: e.pointerId, x, y, t: performance.now(), kind, ball, active: false };
    // Making a snowball needs a hold, so a plain click on the desktop does nothing.
    if (kind === 'ground') {
      holdTimer = setTimeout(() => {
        if (press && !press.active && press.kind === 'ground') begin({ clientX: press.x, clientY: press.y, pointerId: press.id });
      }, HOLD_MS);
    }
  }

  function onMove(e) {
    // The pointer's own movement (always watched; cheap): for the breeze and the flakes.
    const now = performance.now();
    const dt = Math.max(1, now - pointer.t) / 1000;
    if (dt < 0.5) {
      const vx = (e.clientX - pointer.x) / dt;
      const vy = (e.clientY - pointer.y) / dt;
      pointer.vx = Math.max(-1500, Math.min(1500, pointer.vx * 0.6 + vx * 0.4));
      pointer.vy = Math.max(-1500, Math.min(1500, pointer.vy * 0.6 + vy * 0.4));
      pointer.push = Math.min(1, Math.max(pointer.push, Math.hypot(pointer.vx, pointer.vy) / 900));
    }
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.t = now;

    if (!press || e.pointerId !== press.id) return;
    const dist = Math.hypot(e.clientX - press.x, e.clientY - press.y);
    if (!press.active && dist > (press.kind === 'sky' ? AIM_SLOP : SLOP)) begin(e);
    if (!press.active) return;
    if (press.kind === 'sky') {
      if (!api.aim) return;
      // A slingshot: drag back, it flies the other way, faster the further it's pulled.
      const k = scale();
      let vx = (press.x - e.clientX) * 6.5;
      let vy = (press.y - e.clientY) * 6.5;
      const v = Math.hypot(vx, vy);
      const max = 2300 * k;
      if (v > max) {
        vx *= max / v;
        vy *= max / v;
      }
      api.aim.vx = vx;
      api.aim.vy = vy;
    } else world.drag(e.clientX, e.clientY);
    onChange();
  }

  function end(e, cancelled = false) {
    if (!press || (e && e.pointerId !== press.id)) return;
    clearTimeout(holdTimer);
    const p = press;
    press = null;
    lockSelection(false);
    if (p.active) {
      if (p.kind === 'sky') {
        const a = api.aim;
        api.aim = null;
        if (a && !cancelled && Math.hypot(a.vx, a.vy) > 150 * scale()) world.throwBall(a.x, a.y, a.vx, a.vy);
      } else world.release();
    } else if (p.kind === 'ball' && !cancelled) {
      // A click on the snowman pokes it.
      if (world.snowman() && world.rootOf(p.ball) === world.snowman().base) world.poke(p.ball, p.x);
    }
    onChange();
  }

  const onUp = (e) => end(e);
  const onCancel = (e) => end(e, true);
  const onKey = (e) => {
    if (e.key === 'Escape' && press?.active && press.kind === 'sky') end(null, true);
  };
  const onBlur = () => end(null, true);

  window.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onKey);
  window.addEventListener('blur', onBlur);

  function detach() {
    end(null, true);
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('blur', onBlur);
  }

  return api;
}
