// The rain: one canvas over the wallpaper and under everything else (z-index 1, as the snow's
// sky), drawn in the Seasonal Engine's shared frame (libs/seasonal/frames.js), at the quality
// its shared frame budget gives it (budget.js). Fetched only while an experience that's on asks
// for rain (components/rain/rainEffect.js), and given back entirely when none does.
//
//   startRain(config, opts)  starts it with nothing showing. opts: { budget, presence }
//   show(ms) / hide(ms)      it arrives (the rain begins at the top and fills in, the sky
//                            darkens) or leaves (no new drops start, the sky clears); each
//                            resolves once it's done
//   update(config)           new config: rainConfig (effectConfig.js)
//   suspend() / resume()     nothing runs at all (the tab is hidden), then it carries on
//   dispose()                the canvas, its WebGL context, sprites, listeners, timers, frames
//                            and its seat in the frame budget all go
//
// It draws with WebGL (webgl.js), or with Canvas 2D (draw.js) where WebGL isn't available, or
// if another seasonal effect's WebGL layer is still on the page (the snow's, leaving: seasonal
// effects never hold two WebGL contexts at once). If the GPU drops the context, it carries on
// with Canvas 2D on a new canvas.
//
// What moves it: the rain falls and the clouds drift while it's on and nothing holds it still.
// Paused (the user's switch), Reduce Motion or Seasonal animations off, it's drawn once as it
// is and holds still: no frames are asked for at all, and arriving or leaving is one CSS
// opacity transition. A hidden tab asks for no frames either.

import { cancelFrame, markDrawn, requestFrame } from '../seasonal/frames.js';
import { createGLRain } from './webgl.js';
import { createRainRenderer } from './draw.js';
import { createRainfall, rainScale } from './rainfall.js';
import { createGlass } from './glass.js';
import { createWeather } from './weather.js';
import { MAX_DROPS, MAX_GLASS, canvasDpr, dropCount, glassCount, initialProfile, profileOf } from './quality.js';
import { RAIN_FRAME_RATES } from './effectConfig.js';
import { resetRainStatus, setRainStatus } from './status.js';

const OWNER = 'rain';
const SKY_FPS = 12; // clouds drifting, drops on the glass, but no rainfall (an experience asking only for a sky)
const FALLBACK_MS = 1000; // a fade's promise is kept even when no frames come (a hidden tab)
const LEVELS = ['low', 'balanced', 'high', 'ultra'];

const browserEnv = () => ({ window, document, requestFrame, cancelFrame, markDrawn });

// Outside the frame budget (tests, or no engine): a seat that holds its level.
function fixedSeat(profile) {
  let current = profile;
  let auto = false;
  return {
    get profile() {
      return current;
    },
    get auto() {
      return auto;
    },
    set(next) {
      if (LEVELS.includes(next)) current = next;
    },
    setAuto(on) {
      auto = Boolean(on);
    },
    sample: () => null,
    leave() {},
  };
}

/**
 * Starts the rain. A start that fails part-way gives back what it had taken (its listeners,
 * its seat in the frame budget, its canvas and context) before the error reaches the caller.
 * `env` (tests): { window, document, requestFrame, cancelFrame, markDrawn, makeCanvas }.
 */
export function startRain(initial, opts = {}, env = browserEnv()) {
  const taken = { cleanups: [], canvas: null, renderer: null };
  try {
    return runRain(initial, opts, env, taken);
  } catch (err) {
    for (const fn of taken.cleanups.splice(0)) {
      try {
        fn();
      } catch {
        // Give back the rest.
      }
    }
    try {
      taken.renderer?.dispose();
    } catch {
      // It may be what failed.
    }
    taken.canvas?.remove();
    resetRainStatus();
    throw err;
  }
}

function runRain(initial, opts, env, taken) {
  const { window: win, document: doc } = env;
  let cfg = initial;
  let disposed = false;
  const cleanups = taken.cleanups;
  const on = (target, type, fn, options) => {
    target.addEventListener(type, fn, options);
    cleanups.push(() => target.removeEventListener(type, fn, options));
  };

  // ── The canvas ──
  function makeLayer(instead) {
    const c = doc.createElement('canvas');
    c.className = 'rain-layer';
    c.setAttribute('aria-hidden', 'true');
    c.style.zIndex = '1';
    c.style.opacity = instead ? instead.style.opacity : '0';
    if (instead?.style.transition) c.style.transition = instead.style.transition;
    if (instead?.parentNode?.insertBefore) instead.parentNode.insertBefore(c, instead);
    else doc.body.appendChild(c);
    return c;
  }
  let canvas = makeLayer(null);
  taken.canvas = canvas;
  // A canvas that has had a WebGL context can't have a 2D one: Canvas 2D gets a new canvas, in
  // the old one's place, showing as it was. Mid-fade (held still: one CSS transition), it fades
  // on from where the old one was, for the time left.
  function swapCanvas() {
    const old = canvas;
    const shown = cssFade ? win.getComputedStyle?.(old)?.opacity : null;
    canvas = makeLayer(old);
    if (shown != null && shown !== '') {
      canvas.style.transition = 'none';
      canvas.style.opacity = shown;
      void win.getComputedStyle?.(canvas)?.opacity;
      canvas.style.transition = `opacity ${Math.round(Math.max(0, fadeEnds - clock()))}ms ease`;
      canvas.style.opacity = presenceTo > 0 ? '1' : '0';
    }
    old.remove();
    taken.canvas = canvas;
  }

  // ── The scene ──
  const rain = createRainfall(MAX_DROPS);
  const glass = createGlass(MAX_GLASS);
  const weather = createWeather();
  const sprites = env.makeCanvas ? { makeCanvas: env.makeCanvas } : {};
  const glassDrops = glass.capacity + glass.trail.capacity;

  // ── The renderer: WebGL, or Canvas 2D ──
  const otherWebGL = () => Boolean(doc.querySelector?.('canvas[data-renderer="webgl"]:not(.rain-layer)'));
  function canvasRenderer() {
    try {
      return createRainRenderer(canvas, { ...sprites, glassCapacity: glassDrops });
    } catch {
      swapCanvas(); // the canvas had a WebGL context
      return createRainRenderer(canvas, { ...sprites, glassCapacity: glassDrops });
    }
  }
  // Held still and fading as a whole (see setPresence), before anything else is set up: the
  // canvas swap reads them.
  let cssFade = false;
  let fadeEnds = 0;
  let presenceTo = Math.min(1, Math.max(0, opts.presence ?? 0));
  const clock = () => win.performance?.now?.() ?? Date.now();
  let why = otherWebGL() ? 'shared' : null; // why it isn't WebGL (status.js)
  let renderer = why ? null : createGLRain(canvas, { ...sprites, drops: MAX_DROPS, glass: glassDrops, onLost: () => fallBack() });
  if (!renderer) {
    why ??= 'unavailable';
    renderer = canvasRenderer();
  }
  taken.renderer = renderer;

  // ── Space and quality ──
  let vw = win.innerWidth || 1;
  let vh = win.innerHeight || 1;
  const screenDpr = () => win.devicePixelRatio || 1;
  const auto = cfg.quality === 'auto';
  const startProfile = auto ? initialProfile({ width: vw, height: vh, dpr: screenDpr(), webgl: renderer.kind === 'webgl' }) : LEVELS.includes(cfg.quality) ? cfg.quality : 'balanced';
  const seat = opts.budget ? opts.budget.join(OWNER, { profile: startProfile, auto }) : fixedSeat(startProfile);
  cleanups.push(() => seat.leave());
  let applied = null;
  const profile = () => profileOf(renderer.kind, applied ?? seat.profile);

  const scene = {
    overcast: 0,
    clouds: 0,
    cloudX: [0, 0],
    cloudAlpha: 0,
    flash: 0,
    flashX: 0.5,
    rain,
    rainAlpha: 1,
    glass: null,
    glassAlpha: 0,
  };

  // ── State ──
  let presence = presenceTo; // arriving 0 → 1, leaving 1 → 0
  let presenceRate = 1;
  const presenceWaits = [];
  let presenceTimer = 0;
  let amount = cfg.rain; // how much of the rainfall falls (eased towards cfg.rain)
  let cloudV = null; // how fast the clouds drift, px/s, eased (a turn of the wind turns them slowly)
  let cloudDir = 1;
  // What a frame passes on, in objects made once (a frame allocates none).
  const weatherIn = { wind: 0, lightning: false };
  const glassIn = { count: 0, wet: 0, slope: 0 };
  const countIn = { vw: 0, vh: 0, intensity: 'moderate', amount: 1, spell: 1 };
  let suspended = false;
  let mqReduced = false;
  let raf = 0;
  let lastDraw = 0;
  let due = 0; // when the next frame is to be drawn
  let staticDrawn = false;

  const still = () => mqReduced || !cfg.animations || cfg.paused;
  const hidden = () => Boolean(doc.hidden);
  // (With nothing to draw with, nothing moves: no frames.)
  const moving = () => !still() && !hidden() && !suspended && !disposed && renderer.kind !== 'none';

  function applyProfile() {
    applied = seat.profile;
    renderer.resize(vw, vh, canvasDpr(renderer.kind, applied, screenDpr()));
    canvas.dataset.quality = applied;
    canvas.dataset.renderer = renderer.kind;
    staticDrawn = false;
    setRainStatus({ quality: applied });
  }

  function publish() {
    setRainStatus({ running: true, renderer: renderer.kind, why: renderer.kind === 'webgl' ? null : why, quality: seat.profile, still: mqReduced || !cfg.animations, paused: Boolean(cfg.paused) });
  }

  function resize() {
    vw = win.innerWidth || 1;
    vh = win.innerHeight || 1;
    rain.resize(vw, vh);
    glass.resize(vw, vh, rainScale(vh));
    applyProfile();
  }

  // The GPU dropped the WebGL context (or WebGL broke): carry on with Canvas 2D on a new canvas.
  function fallBack() {
    if (disposed || renderer.kind !== 'webgl') return;
    why = 'lost';
    renderer.dispose();
    swapCanvas();
    try {
      renderer = createRainRenderer(canvas, { ...sprites, glassCapacity: glassDrops });
    } catch (err) {
      console.warn('[rain] The GPU dropped the rain’s WebGL context, and there’s no Canvas 2D to fall back on.', err);
      renderer = { kind: 'none', resize() {}, render() {}, clear() {}, dispose() {} };
    }
    taken.renderer = renderer;
    applyProfile();
    publish();
    wake();
  }

  // What's drawn: the weather and the presence, made into the scene (one object, reused).
  function compose() {
    const p = profile();
    const sky = cfg.overcast * presence;
    // Heavier rain under a darker sky; a lull lets a little light through.
    scene.overcast = sky * (0.9 + 0.22 * (Math.min(1.4, weather.spell) - 0.9));
    scene.clouds = sky > 0 ? p.clouds : 0;
    scene.cloudAlpha = sky;
    scene.flash = cfg.lightning && !still() ? weather.flash * Math.max(0.35, cfg.overcast) * presence : 0;
    scene.flashX = weather.flashX;
    // The streaks fade only at the very end of leaving (until then, fewer start).
    scene.rainAlpha = Math.min(1, presence / 0.25);
    scene.glass = cfg.drops && p.glass > 0 ? glass : null;
    scene.glassAlpha = presence;
  }

  function countFor(share, spell) {
    countIn.vw = vw;
    countIn.vh = vh;
    countIn.intensity = cfg.intensity;
    countIn.amount = amount * share;
    countIn.spell = spell;
    return dropCount(renderer.kind, applied, countIn);
  }

  function draw() {
    compose();
    renderer.render(scene);
    env.markDrawn?.(); // a frame that's drawn anyway: followers (the Dock lights' twinkle) take their turn in it
  }

  // ── The frame ──
  function frame(now) {
    raf = 0;
    if (disposed) return;
    if (!moving()) {
      lastDraw = 0;
      if (!staticDrawn && !hidden() && !suspended) drawStill();
      return;
    }
    const fps = cfg.rain > 0 || amount > 0 ? profile().fps : SKY_FPS;
    const interval = 1000 / fps;
    // Drawn at its own rate, whatever the display's: on schedule, so a display whose refresh
    // doesn't divide it (100 Hz) still averages it, rather than the next refresh after a full
    // interval (25 frames a second at 100 Hz for 30). A new level is drawn at once: resizing the
    // canvas clears it.
    const onTime = now >= due - 1.5;
    if (!lastDraw || onTime || applied === null || seat.profile !== applied) {
      const dt = lastDraw ? Math.min(0.1, (now - lastDraw) / 1000) : 0;
      // The budget hears how long the frame took against the rate it expects for the level; when
      // the rain draws more slowly on purpose (only a sky, or Canvas 2D at Ultra), in proportion.
      const expected = RAIN_FRAME_RATES[applied] || fps;
      if (seat.sample(lastDraw ? ((now - lastDraw) * fps) / expected : 0) || applied === null || seat.profile !== applied) applyProfile();
      // On schedule, it keeps its cadence; drawn early (a new level) or far behind, it starts afresh.
      due = lastDraw && onTime && now - due < interval ? due + interval : now + interval;
      lastDraw = now;
      step(dt);
      if (presence === 0 && presenceTo === 0) {
        // Gone: nothing left to draw, nothing to ask for.
        renderer.clear();
        staticDrawn = true;
        return;
      }
      draw();
      staticDrawn = false;
    }
    raf = env.requestFrame(frame, OWNER);
  }

  function step(dt) {
    if (!(dt > 0)) return;
    // Presence: arriving or leaving, at the rate its transition gives.
    if (presence !== presenceTo) {
      const s = presenceRate * dt;
      presence = presenceTo > presence ? Math.min(presenceTo, presence + s) : Math.max(presenceTo, presence - s);
      if (presence === presenceTo) finishPresence();
    }
    // How much rain falls follows a change gently (a new phase, or a holiday arriving).
    if (amount !== cfg.rain) {
      const s = 0.2 * dt;
      amount = cfg.rain > amount ? Math.min(cfg.rain, amount + s) : Math.max(cfg.rain, amount - s);
    }
    weatherIn.wind = cfg.wind;
    weatherIn.lightning = cfg.lightning && presence > 0;
    weather.step(dt, weatherIn);
    rain.step(dt, countFor(Math.min(1, presence * 1.15), weather.spell), weather.slope);
    // The clouds drift with the wind, slowly, and even in a calm; when the wind turns, they slow
    // and turn with it over a few seconds.
    if (weather.slope !== 0) cloudDir = weather.slope < 0 ? -1 : 1;
    const target = (6 + 26 * Math.abs(weather.slope)) * rainScale(vh) * cloudDir;
    cloudV = cloudV === null ? target : cloudV + (target - cloudV) * Math.min(1, dt / 4);
    scene.cloudX[0] += cloudV * dt;
    scene.cloudX[1] += cloudV * 0.55 * dt;
    glassIn.count = cfg.drops ? glassCount(renderer.kind, applied, cfg.intensity) : 0;
    glassIn.wet = amount;
    glassIn.slope = weather.slope;
    glass.step(dt, glassIn);
  }

  // Held still: drawn once, as it is (or, if nothing has fallen yet, as if it had been raining a
  // while), and nothing more until something changes.
  function drawStill() {
    if (applied === null || seat.profile !== applied) applyProfile();
    if (presence > 0 && rain.falling === 0 && amount > 0) rain.fill(countFor(1, 1), weather.slope);
    if (presence > 0 && cfg.drops && glass.showing === 0) {
      // A few drops already on the glass, as after a while of rain (a quarter-second at a time).
      glassIn.count = glassCount(renderer.kind, applied, cfg.intensity);
      glassIn.wet = amount;
      glassIn.slope = weather.slope;
      for (let k = 0; k < 48; k += 1) glass.step(0.25, glassIn);
    }
    if (presence === 0) renderer.clear();
    else draw();
    staticDrawn = true;
  }

  function wake() {
    if (disposed || raf || hidden() || suspended) return;
    raf = env.requestFrame(frame, OWNER);
  }
  function rest() {
    if (raf) env.cancelFrame(raf);
    raf = 0;
    lastDraw = 0;
  }

  // ── Arriving and leaving ──
  function settlePresence() {
    for (const resolve of presenceWaits.splice(0)) resolve();
  }
  // Presence has reached where it was going.
  function finishPresence() {
    win.clearTimeout(presenceTimer);
    presenceTimer = 0;
    presence = presenceTo;
    cssFade = false;
    if (presence === 0) {
      rain.clear();
      glass.clear();
      renderer.clear();
    }
    staticDrawn = false;
    settlePresence();
  }
  function setPresence(target, ms) {
    settlePresence(); // whoever waited for the last change carries on
    win.clearTimeout(presenceTimer);
    presenceTimer = 0;
    presenceTo = target;
    const done = new Promise((resolve) => presenceWaits.push(resolve));
    cssFade = still() && ms > 0;
    if (cssFade) {
      // Held still: drawn as it'll be, then the canvas fades as a whole, once.
      if (target > 0) presence = target;
      void win.getComputedStyle?.(canvas)?.opacity; // so a canvas added just now fades from 0
      canvas.style.transition = `opacity ${Math.round(ms)}ms ease`;
      canvas.style.opacity = target > 0 ? '1' : '0';
      fadeEnds = clock() + ms;
      presenceTimer = win.setTimeout(finishPresence, ms);
    } else {
      canvas.style.transition = 'none';
      canvas.style.opacity = '1';
      if (!(ms > 0) || presence === target) finishPresence();
      else {
        presenceRate = Math.max(0.05, Math.abs(target - presence) / (ms / 1000));
        presenceTimer = win.setTimeout(finishPresence, ms + FALLBACK_MS); // should no frames come
      }
    }
    staticDrawn = false;
    wake();
    return done;
  }
  cleanups.push(() => win.clearTimeout(presenceTimer));

  // ── Resizing (debounced: a window drag fires many) ──
  let resizeTimer = 0;
  on(win, 'resize', () => {
    win.clearTimeout(resizeTimer);
    resizeTimer = win.setTimeout(() => {
      if (disposed) return;
      resize();
      wake();
    }, 150);
  });
  cleanups.push(() => win.clearTimeout(resizeTimer));

  // ── A hidden tab does nothing; coming back carries on without a jump ──
  on(doc, 'visibilitychange', () => {
    if (hidden()) rest();
    else {
      staticDrawn = false;
      wake();
    }
  });

  // ── Reduce Motion (the engine also says so, as animations: false; this follows it live) ──
  const mq = win.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
  if (mq) {
    mqReduced = Boolean(mq.matches);
    const onMq = () => {
      mqReduced = Boolean(mq.matches);
      staticDrawn = false;
      publish();
      wake();
    };
    mq.addEventListener?.('change', onMq);
    cleanups.push(() => mq.removeEventListener?.('change', onMq));
  }

  resize();
  publish();
  if (presence > 0) canvas.style.opacity = '1';

  return {
    get canvas() {
      return canvas;
    },
    /** It arrives over `ms`; resolves once it's fully there. */
    show(ms = 0) {
      return setPresence(1, ms);
    },
    /** It leaves over `ms`; resolves once it's gone from the screen. */
    hide(ms = 0) {
      return setPresence(0, ms);
    },
    /** New config (rainConfig). */
    update(next) {
      const prev = cfg;
      cfg = next;
      if (next.quality !== prev.quality) {
        seat.setAuto(next.quality === 'auto');
        seat.set(next.quality === 'auto' ? seat.profile : next.quality, 'chosen');
      }
      // Holding still now, it doesn't ease: arriving or leaving is done (unless it's already
      // fading as a whole).
      if (still() && !cssFade && presence !== presenceTo) finishPresence();
      staticDrawn = false;
      publish();
      wake();
    },
    suspend() {
      suspended = true;
      rest();
    },
    resume() {
      if (!suspended) return;
      suspended = false;
      staticDrawn = false;
      wake();
    },
    /** For diagnostics and tests: what it's doing. */
    state() {
      return {
        renderer: renderer.kind,
        presence,
        presenceTo,
        amount,
        profile: applied,
        falling: rain.falling,
        glass: glass.showing,
        slope: weather.slope,
        spell: weather.spell,
        drift: cloudV ?? 0, // how fast the clouds drift, px/s (+ is to the right)
        flash: scene.flash,
        moving: moving(),
        still: still(),
        suspended,
        frame: Boolean(raf),
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      rest();
      for (const fn of cleanups.splice(0)) {
        try {
          fn();
        } catch {
          // Give back the rest.
        }
      }
      settlePresence();
      renderer.dispose();
      canvas.remove();
      resetRainStatus();
    },
  };
}
