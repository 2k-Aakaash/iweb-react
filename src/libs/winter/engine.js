// The snow's engine (Winter Wonderland's and Christmas's): loaded only while an experience that's
// on asks for snow, and given back entirely when none does (dispose: the loop, listeners,
// observers and timers stop; the WebGL context is released; the canvases and cached sprites go).
//
// Layers (all ignore the pointer; input comes from window listeners that act only on the empty
// desktop, interactions.js):
//   .winter-sky    z 1     the snow in the picture: lying on everything in the wallpaper and
//                          falling through it (WebGL, or Canvas 2D without it), behind the
//                          clock, search bar, widgets and Dock
//   .winter-play   z 150   snowballs, the snowman, throws, loose snow: above the clock and the
//                          search bar, below the Dock, widgets and windows
//   .winter-front  z 1006  snow on top of the Dock and widgets, and a few close flakes: above
//                          them, below windows, panels and menus
//
// One frame loop, running only while something needs it. The snow is drawn at
// the profile's frame rate (30 fps by default); the physics steps at a fixed 1/120 s,
// interpolated when drawn, and only while something moves; the play layer is drawn only when
// something on it changed. A hidden tab stops everything, and resuming carries on from where
// it was. Frames come from the Seasonal Engine's shared frame (libs/seasonal/frames.js), and
// quality from its shared frame budget (libs/seasonal/budget.js: opts.budget), when it runs as
// the Seasonal Engine's snow; on its own it keeps its own performance manager (quality.js).
//
// The snow is an effect of the Seasonal Engine (components/winter/snowEffect.js drives it):
//   show(ms) / hide(ms)   the snow arriving or leaving: the snowfall builds up (or dies away)
//                         flake by flake, and the lying snow, the snowballs and the Dock's drifts
//                         fade in (or out)
//   setDensity(d)         how much of the snowfall falls (a holiday starts gently, then thickens)
//   setInteractive(on)    whether it can be touched at all (not while arriving or leaving);
//                         turned off, a held snowball is let go safely
//   setAllow({ … })       which interactions the experiences that are on offer
//   setAccumulate(on)     whether snow settles (only once the scene is fully there)
//   setLook(look)         the experience's touches (Christmas: a Santa hat)
//   setStill(on)          everything holds still (Seasonal animations off), like Reduce Motion
//   suspend() / resume()  nothing runs at all, then carries on

import { createGLSnow, createCanvasSnow, groundBytes, makeFlakes } from './snowfall.js';
import { createWorld, SIZES } from './physics.js';
import { createSnowpack, N } from './snowpack.js';
import { buildTerrain } from './terrain.js';
import { analyzeScene, frontLight, glowAt, snowLight } from './scene.js';
import { createWind } from './wind.js';
import { MAX_FLAKES, PLAY_FPS, PROFILES, canvasDpr, createPerformanceManager, initialProfile, playDpr } from './quality.js';
import { drawPlay, releaseSprites } from './draw.js';
import { createLedges, drawFront, releaseFrontSprites } from './front.js';
import { attachInteractions } from './interactions.js';
import { DRESS_KEYS, EMPTY_DRESS, WINTER_COMMAND, WORLD_VERSION, loadWorld, worldPref } from './prefs.js';
import { cancelFrame, markDrawn, requestFrame } from '../seasonal/frames.js';
import { resetWinterStatus, setWinterController, setWinterStatus } from './status.js';
import { currentWallpaperUrl, onWallpaperChange } from '../wallpaper/wallpaperRenderer.js';

const COUNT = { light: 0.32, moderate: 0.6, heavy: 0.85, blizzard: 1 };
const SPEED = { light: 0.85, moderate: 1, heavy: 1.15, blizzard: 1.55 };
const VEIL = { light: 0, moderate: 0, heavy: 0.03, blizzard: 0.07 };
const LEDGE_RATE = { light: 0.004, moderate: 0.008, heavy: 0.014, blizzard: 0.02 }; // of full, per second
const MAX_FG = PROFILES.ultra.foreground;
const SAVE_MS = 2000;
const SNOW_SAVE_MS = 30000;
// Snow thickness (CSS px at scale 1): on the wallpaper's shapes, on its ground, in a drift.
const SCENE_T = 7;
const GROUND_T = 12;
const DRIFT_T = 26;
const NEUTRAL = { level: 0.8, tint: [0.92, 0.95, 1], sun: null, mean: 0.4 };
// What a snowman puts on by himself when his head goes on (an experience's look can say more).
const AUTO_DRESS = ['eyes', 'nose', 'mouth', 'arms'];

const reducedMotionQuery = () => window.matchMedia?.('(prefers-reduced-motion: reduce)');
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function makeLayer(className, z) {
  const c = document.createElement('canvas');
  c.className = `winter-layer ${className}`;
  c.setAttribute('aria-hidden', 'true');
  c.style.zIndex = String(z);
  document.body.appendChild(c);
  return c;
}

/**
 * Starts the snow. A start that fails part-way (a GPU in a bad state, say) gives back what it
 * had taken before the error reaches the caller: its listeners, its seat in the frame budget (so
 * the next start can have one), its renderer and its canvases.
 */
export function startWinter(initial, opts = {}) {
  const taken = { cleanups: [], canvases: new Set(), renderer: null, controller: false };
  try {
    return runWinter(initial, opts, taken);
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
      // It's what failed, perhaps.
    }
    for (const c of taken.canvases) c.remove();
    if (taken.controller) {
      setWinterController(null);
      resetWinterStatus();
    }
    throw err;
  }
}

function runWinter(initial, opts, taken) {
  let settings = initial;
  let disposed = false;
  const cleanups = taken.cleanups;
  const layer = (className, z) => {
    const c = makeLayer(className, z);
    taken.canvases.add(c);
    return c;
  };
  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };

  // ── Space ──
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let scale = Math.min(1.6, Math.max(0.6, Math.min(vw / 1440, vh / 900)));
  const screenDpr = () => window.devicePixelRatio || 1;
  let scene = { ground: null, cover: null, glow: null, light: NEUTRAL };
  let terrain = buildTerrain({ mode: settings.terrain, ground: null, vw, vh });
  const drift = () => !terrain.fromWallpaper; // snow gathers along the bottom of the screen
  const thickGround = () => (drift() ? DRIFT_T : GROUND_T) * scale;
  // How deep the snow on the ground raises it for snowballs (physics sinks them partly in).
  const maxDepth = () => (drift() ? DRIFT_T : GROUND_T * 0.82) * scale;

  // ── Layers and renderer ──
  const skyCanvas = layer('winter-sky', 1);
  const playCanvas = layer('winter-play', 150);
  const frontCanvas = layer('winter-front', 1006);
  const playCtx = playCanvas.getContext('2d');
  const frontCtx = frontCanvas.getContext('2d');

  let flakes = makeFlakes(MAX_FLAKES, settings.depth / 100);
  let renderer = createGLSnow(skyCanvas, flakes, { onLost: () => fallBack() });
  function fallBack() {
    // The GPU dropped the context (or WebGL broke): carry on with Canvas 2D on a new canvas.
    if (disposed || renderer?.kind === 'canvas') return;
    renderer?.dispose();
    const old = sky.canvas;
    const fresh = layer('winter-sky', 1);
    old.replaceWith(fresh);
    taken.canvases.delete(old);
    renderer = createCanvasSnow(fresh, flakes);
    taken.renderer = renderer;
    sky.canvas = fresh;
    resizeLayers();
    renderer.setScene(scene);
    uploadGround();
    setWinterStatus({ renderer: 'canvas' });
    wakeLoop();
  }
  const sky = { canvas: skyCanvas };
  if (!renderer) renderer = createCanvasSnow(skyCanvas, flakes);
  taken.renderer = renderer;

  const auto = settings.quality === 'auto';
  const startProfile = auto ? initialProfile({ width: vw, height: vh, dpr: screenDpr(), webgl: renderer.kind === 'webgl', maxTexture: renderer.maxTexture }) : settings.quality;
  const perf = opts.budget ? opts.budget.join('snow', { profile: startProfile, auto }) : createPerformanceManager({ profile: startProfile, auto });
  cleanups.push(() => perf.leave?.());
  let appliedProfile = perf.profile; // the budget may lower it when another effect's frames run long

  let dprSky = 1;
  let dprPlay = 1;
  function resizeLayers() {
    dprSky = canvasDpr(perf.profile, screenDpr());
    dprPlay = playDpr(perf.profile, screenDpr());
    renderer.resize(vw, vh, dprSky);
    // For diagnostics (and tests of the production build): what's drawing, at what quality.
    sky.canvas.dataset.renderer = renderer.kind;
    sky.canvas.dataset.quality = perf.profile;
    for (const c of [playCanvas, frontCanvas]) {
      c.width = Math.round(vw * dprPlay);
      c.height = Math.round(vh * dprPlay);
    }
    playDirty = true;
    frontDirty = true;
    staticDrawn = false;
  }

  // ── The scene ──
  const pack = createSnowpack();
  const world = createWorld();
  const wind = createWind();
  const ledges = createLedges();
  const applySpace = () => {
    world.setSpace({ vw, vh, scale, terrain, pack, maxDepth: maxDepth() });
  };
  applySpace();
  // What may be played with: the user's switches, and what the experiences on offer.
  const playable = () => ({ rolling: settings.rolling && allow.rolling, snowman: settings.snowman && allow.snowman, throwing: settings.throwing && allow.throwing });
  const applyOpts = () => Object.assign(world.opts, playable());

  // The scene's light, for everything drawn on the 2D layers.
  let light = null;
  function updateLight() {
    const l = scene.light;
    const flake = l.tint.map((c) => Math.min(1, (0.95 * 0.55 + c * 0.45) * (0.75 + 0.3 * l.level)));
    light = {
      glow: scene.glow,
      tint: l.tint,
      level: l.level,
      sun: l.sun,
      sunColor: l.sun && scene.glow ? glowAt(scene.glow, l.sun.x * vw, l.sun.y * vh, vw, vh) : [1, 1, 1],
      snow: snowLight(l.tint.map((c) => c * (0.55 + 0.45 * l.level)), l.tint, l.level),
      ...frontLight(scene.glow, l.tint, l.level, l.sun), // key, fill: on the snowman
      flake,
      vw,
      vh,
    };
  }
  updateLight();

  // Close flakes: few, near, large, out of focus; moved on the CPU (there are at most 10).
  const fgState = new Float32Array(MAX_FG * 5); // x, y, size, speed, phase
  const fgOut = new Float32Array(MAX_FG * 4);
  for (let i = 0; i < MAX_FG; i += 1) {
    fgState[i * 5] = Math.random() * vw;
    fgState[i * 5 + 1] = Math.random() * vh;
    fgState[i * 5 + 2] = (11 + Math.random() * 14) * scale;
    fgState[i * 5 + 3] = (110 + Math.random() * 80) * scale;
    fgState[i * 5 + 4] = Math.random() * 6.28;
  }

  // ── What the Seasonal Engine controls (see the methods at the end) ──
  let presence = opts.presence ?? 1; // how much of the snow is here: 0 none, 1 all of it
  let presenceTo = presence;
  let presenceRate = 1; // per second
  let presenceTimer = 0;
  const presenceWaits = [];
  let density = opts.density ?? 1; // how much of the snowfall falls
  let densityTo = density;
  let interactive = opts.interactive ?? true;
  let accumulate = opts.accumulate ?? true;
  let allow = { parting: true, wind: true, brushing: true, rolling: true, snowman: true, throwing: true, ...opts.allow };
  let look = opts.look ?? null;
  let forcedStill = Boolean(opts.still);
  let suspended = false;
  const layers = () => [sky.canvas, playCanvas, frontCanvas];
  if (presence < 1) for (const c of layers()) c.style.opacity = '0';
  const allowed = (kind) => interactive && allow[kind];
  applyOpts();

  // ── State of the loop ──
  let raf = 0;
  let last = 0;
  let lastSky = 0;
  let time = 0; // the snowfall's clock (s), advancing only while it runs
  let fall = 0; // the fall clock (time × the intensity's speed)
  let speedMul = SPEED[settings.intensity];
  let growAcc = 0;
  let groundDirty = true;
  let playDirty = true;
  let frontDirty = true;
  let lastGroundUpload = 0;
  let lastPlay = 0;
  let digging = false;
  let mqReduced = Boolean(reducedMotionQuery()?.matches);
  let reduced = mqReduced || forcedStill;
  let staticDrawn = false;
  const pointer = { x: -9999, y: -9999, vx: 0, vy: 0, push: 0, moved: 0, t: 0 };
  const groundBuf = new Uint8Array(N * 4);

  resizeLayers();

  const skyRunning = () => !settings.paused && !reduced && !document.hidden;
  const fgCount = () => (settings.foreground && !reduced ? Math.round(PROFILES[perf.profile].foreground * COUNT[settings.intensity]) : 0);

  function skyUniforms() {
    const cov = pack.coverage;
    return {
      w: vw,
      h: vh,
      dpr: dprSky,
      time,
      fall,
      fallRate: skyRunning() ? speedMul : 0,
      drift: wind.drift,
      wind: skyRunning() ? wind.value : 0,
      turb: (0.55 + (settings.wind / 100) * 0.9) * (settings.intensity === 'blizzard' ? 1.3 : 1),
      scale,
      pointer: [pointer.x, pointer.y, settings.interactiveSnow && allowed('parting') ? pointer.push : 0],
      pvel: [pointer.vx, pointer.vy],
      haze: settings.depth / 100,
      presence: presence * density,
      count: Math.round(PROFILES[perf.profile].flakes * COUNT[settings.intensity]),
      thick: settings.sceneSnow ? SCENE_T * scale * smooth(0.02, 0.6, cov) : 0,
      thickGround: thickGround(),
      mode: drift() ? 1 : 0,
      veil: VEIL[settings.intensity] * (settings.paused ? 0.5 : 1) * presence,
      tint: scene.light.tint,
      level: scene.light.level,
    };
  }

  function uploadGround() {
    renderer.setGround(groundBytes(pack, terrain, vw, vh, groundBuf));
  }

  function stepForeground(dt) {
    const n = fgCount();
    const w = wind.value * 1.8;
    const here = presence * density * 1.1;
    for (let i = 0; i < n; i += 1) {
      const o = i * 5;
      fgState[o + 4] += dt * 1.1;
      fgState[o + 1] += fgState[o + 3] * speedMul * dt;
      fgState[o] += (w + Math.sin(fgState[o + 4]) * 30 * scale) * dt;
      if (fgState[o + 1] > vh + 40) {
        fgState[o + 1] = -40;
        fgState[o] = Math.random() * vw;
      }
      if (fgState[o] < -50) fgState[o] += vw + 100;
      else if (fgState[o] > vw + 50) fgState[o] -= vw + 100;
      let x = fgState[o];
      let y = fgState[o + 1];
      if (settings.interactiveSnow && allowed('parting') && pointer.push > 0.02) {
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const dist = Math.hypot(dx, dy);
        const r = 200 * scale;
        if (dist < r && dist > 0.1) {
          const k = pointer.push * (1 - dist / r) * 60 * scale;
          x += (dx / dist) * k;
          y += (dy / dist) * k;
        }
      }
      fgOut[i * 4] = x;
      fgOut[i * 4 + 1] = y;
      fgOut[i * 4 + 2] = fgState[o + 2];
      // Arriving or leaving, the close flakes come and go one by one, as the rest do.
      const t0 = (i + 0.5) / n;
      fgOut[i * 4 + 3] = (0.3 + 0.14 * Math.sin(fgState[o + 4] * 0.7 + i)) * smooth(t0 - 0.05, t0 + 0.15, here);
    }
  }

  // ── Saving ──
  let saveTimer = 0;
  let lastSnowSave = Date.now();
  let restored = false; // nothing is saved until the saved world has been read back
  function save() {
    clearTimeout(saveTimer);
    saveTimer = 0;
    if (disposed || !restored) return;
    worldPref.set({ v: WORLD_VERSION, balls: world.serialize(), dress: world.dress, snow: pack.serialize(), at: Date.now() });
    lastSnowSave = Date.now();
  }
  const saveSoon = () => {
    if (!saveTimer) saveTimer = setTimeout(save, SAVE_MS);
  };

  // ── Status for the island, Control Center and the desktop's controls ──
  let lastStatus = 0;
  function publish() {
    const man = world.snowman();
    setWinterStatus({
      running: true,
      renderer: renderer.kind,
      quality: perf.profile,
      stage: world.stage(),
      balls: world.balls.length,
      snowman: man && settings.snowman
        ? { x: Math.round(man.head.x), top: Math.round(man.head.y - man.head.r * 1.9), bottom: Math.round(man.base.y + man.base.r), dress: world.dress, small: man.small }
        : null,
      reducedMotion: reduced,
      paused: settings.paused,
    });
  }

  // ── The frame ──
  function frame(now) {
    raf = 0;
    if (disposed) return;
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    let keep = false;
    let drawSky = false;

    // Arriving or leaving (presence), and how much of the snowfall falls (density): eased.
    let fading = false;
    if (presence !== presenceTo) {
      const step = presenceRate * Math.max(dt, 1 / 120);
      presence = presenceTo > presence ? Math.min(presenceTo, presence + step) : Math.max(presenceTo, presence - step);
      if (presence === presenceTo) settlePresence();
      fading = true;
    }
    if (density !== densityTo) {
      const step = 0.25 * Math.max(dt, 1 / 120);
      density = densityTo > density ? Math.min(densityTo, density + step) : Math.max(densityTo, density - step);
      fading = true;
    }
    if (fading) {
      keep = true;
      drawSky = true;
      if (fgCount()) frontDirty = true;
      if (!skyRunning()) stepForeground(0);
    }

    // The snow, at the profile's rate.
    if (skyRunning()) {
      keep = true;
      const interval = 1000 / PROFILES[perf.profile].fps;
      if (!lastSky || now - lastSky >= interval - 1.5) {
        const sdt = lastSky ? Math.min(0.1, (now - lastSky) / 1000) : 0;
        const change = perf.sample(lastSky ? now - lastSky : 0);
        if (change || perf.profile !== appliedProfile) {
          appliedProfile = perf.profile;
          resizeLayers();
          setWinterStatus({ quality: perf.profile });
        }
        lastSky = now;
        time += sdt;
        speedMul += (SPEED[settings.intensity] - speedMul) * Math.min(1, sdt * 1.5);
        fall += sdt * speedMul;
        // The pointer's breeze fades when it stops.
        pointer.push *= Math.exp(-sdt / 0.35);
        if (settings.cursorWind && allowed('wind') && now - pointer.t < 120) wind.stir(pointer.vx, scale);
        wind.step(sdt, settings.wind / 100, settings.intensity, scale);
        world.setWind(wind.value);
        stepForeground(sdt);
        drawSky = true;
        if (fgCount()) frontDirty = true; // the close flakes move
        // The snowman's scarf and arms move with the wind.
        if (world.balls.length) playDirty = true;
        // The pointer sweeping low over the snow blows a little off it.
        if (settings.cursorWind && allowed('wind') && now - pointer.t < 80 && Math.abs(pointer.vx) > 700 * scale) {
          const sy = world.surface(pointer.x);
          if (Math.abs(pointer.y - sy) < 40 * scale && pack.at(pointer.x, vw) > 0.05) world.blow(pointer.x, sy, pointer.vx, 2);
        }
        // Snow settles: on the ground, on the wallpaper's shapes, on the Dock and widgets.
        growAcc += sdt;
        if (growAcc >= 0.25) {
          if (settings.accumulation > 0 && accumulate) {
            const step = vw / (N - 1);
            pack.grow(growAcc, settings.intensity, settings.accumulation / 50, Math.max(-1, Math.min(1, wind.value / (80 * scale))), (i) => terrain.slope(i * step));
            if (pack.dirty) world.resettle();
            if (settings.widgetSnow && ledges.grow(growAcc, LEDGE_RATE[settings.intensity] * (settings.accumulation / 50), smooth(0.02, 0.5, pack.coverage))) frontDirty = true;
          }
          growAcc = 0;
          if (Date.now() - lastSnowSave > SNOW_SAVE_MS) saveSoon();
        }
      }
    } else if (!staticDrawn) {
      // Paused or reduced motion: the snow stays where it is (drawn once).
      stepForeground(0);
      drawSky = true;
      staticDrawn = true;
      frontDirty = true;
    }

    // Physics, while anything moves.
    let alpha = 1;
    if (world.active) {
      keep = true;
      alpha = world.advance(dt);
      playDirty = true;
      digging = Boolean(world.grabbed) || world.balls.some((b) => b.contact && !b.asleep);
    } else digging = false;

    // Clumps falling off the Dock and widgets.
    if (ledges.step(dt, vh, scale)) {
      keep = true;
      frontDirty = true;
    }

    const events = world.takeEvents();
    if (events.length) {
      // A head on a snowman (two balls are enough): he comes alive with coal eyes, a carrot
      // nose and a smile, and stick arms once he has a middle; unless he's already dressed.
      // The scarf and hat are the user's to add (an experience's look may add them: at
      // Christmas he gets a Santa hat).
      if (events.some((e) => e.type === 'stacked') && world.snowman()) {
        const d = world.dress;
        const list = Array.isArray(look?.dress) && look.dress.length ? look.dress : AUTO_DRESS;
        if (!d.eyes && !d.nose && !d.mouth && !d.arms) world.setDress(Object.fromEntries(list.filter((k) => DRESS_KEYS.includes(k)).map((k) => [k, true])));
      }
      publish();
      saveSoon();
    } else if (keep && now - lastStatus > 250 && world.active) {
      lastStatus = now;
      publish();
    }

    // The snow on the ground: given to the renderer when it changed (often while a ball digs).
    if ((groundDirty || pack.dirty) && now - lastGroundUpload > (digging ? 70 : 450)) {
      uploadGround();
      pack.dirty = false;
      groundDirty = false;
      lastGroundUpload = now;
      drawSky = true;
    } else if (groundDirty || pack.dirty) keep = true;

    if (drawSky) {
      renderer.render(skyUniforms());
      markDrawn(); // a frame that's drawn anyway: the Dock lights' twinkle takes its turn in it
    }

    // The play layer: when something on it changed, at most PLAY_FPS.
    if (playDirty && now - lastPlay < 1000 / PLAY_FPS - 1.5) keep = true;
    else if (playDirty) {
      lastPlay = now;
      drawPlay(playCtx, world, {
        vw, vh, dpr: dprPlay, alpha, time, wind: wind.value, scale, light,
        aim: input.aim, showDress: settings.snowman, look,
        // The drift's own colour (snowfall.js), or the scene's snow on the wallpaper's ground.
        groundSnow: drift() ? light.tint.map((c) => c * (0.62 + 0.36 * light.level)) : light.snow,
      });
      playDirty = false;
    }

    if (frontDirty) {
      frontCtx.setTransform(dprPlay, 0, 0, dprPlay, 0, 0);
      drawFront(frontCtx, ledges, { vw, vh, scale, light, fg: fgOut, fgCount: fgCount(), show: settings.widgetSnow });
      frontDirty = false;
    }

    if (keep && !document.hidden && !suspended) raf = requestFrame(frame, 'snow');
    else last = 0;
  }

  function wakeLoop() {
    if (disposed || raf || document.hidden || suspended) return;
    staticDrawn = false;
    raf = requestFrame(frame, 'snow');
  }

  // ── Arriving and leaving ──
  function settlePresence() {
    clearTimeout(presenceTimer);
    presenceTimer = 0;
    for (const resolve of presenceWaits.splice(0)) resolve();
  }
  function setPresence(target, ms) {
    settlePresence(); // whoever waited for the last change carries on
    presenceTo = target;
    if (reduced || !(ms > 0)) presence = target;
    else presenceRate = Math.max(0.05, Math.abs(target - presence) / (ms / 1000));
    // The layers fade too (the lying snow, the snowballs, the Dock's drifts): coming in, at
    // once; going out, at the end, once the snowfall has mostly stopped.
    const fade = Math.round(Math.min(ms, 1400));
    for (const c of layers()) c.style.transition = reduced || !(ms > 0) ? 'none' : `opacity ${fade}ms ease ${target > 0 ? 0 : Math.max(0, ms - fade)}ms`;
    requestFrame(() => {
      if (disposed) return;
      // Read first, so a layer added this frame fades from where it starts (0) and doesn't jump.
      for (const c of layers()) void getComputedStyle(c).opacity;
      for (const c of layers()) c.style.opacity = target > 0 ? '' : '0';
    }, 'snow');
    staticDrawn = false;
    wakeLoop();
    return new Promise((resolve) => {
      if (presence === presenceTo) {
        resolve();
        return;
      }
      presenceWaits.push(resolve);
      // There or gone by then, whatever happens to the frames (a hidden tab draws none).
      presenceTimer = setTimeout(() => {
        presence = presenceTo;
        settlePresence();
        staticDrawn = false;
        wakeLoop();
      }, ms + 2000);
    });
  }

  // ── The Dock and widgets: where they are, now and then; touching one shakes its snow off ──
  let ledgesSeen = false;
  function readLedges() {
    if (document.hidden) return;
    const start = ledgesSeen || !restored ? 0 : smooth(0.02, 0.5, pack.coverage) * 0.9;
    const changed = ledges.refresh(start);
    if (restored) ledgesSeen = true; // until then, ledges found later still get the saved snow
    if (changed) {
      frontDirty = true;
      wakeLoop();
    }
  }
  const ledgeTimer = setInterval(readLedges, 1000);
  cleanups.push(() => clearInterval(ledgeTimer));
  let touchFrame = 0;
  on(window, 'pointermove', (e) => {
    if (!settings.widgetSnow || !allowed('brushing') || touchFrame) return;
    const { clientX: x, clientY: y, movementX } = e;
    touchFrame = requestFrame(() => {
      touchFrame = 0;
      if (ledges.touch(x, y, (movementX || 0) * 60, scale)) {
        frontDirty = true;
        wakeLoop();
      }
    }, 'snow');
  }, { passive: true });
  cleanups.push(() => cancelFrame(touchFrame));

  // ── The wallpaper: where snow settles, its light, its ground ──
  let analysisSeq = 0;
  async function analyze() {
    const seq = ++analysisSeq;
    const url = currentWallpaperUrl();
    const result = url ? await analyzeScene(url, vw, vh) : { ground: null, cover: null, glow: null, light: NEUTRAL };
    if (disposed || seq !== analysisSeq) return;
    scene = result;
    renderer.setScene(scene);
    updateLight();
    rebuildTerrain();
  }
  function rebuildTerrain() {
    terrain = buildTerrain({ mode: settings.terrain, ground: scene.ground, vw, vh });
    applySpace();
    world.resettle();
    for (const b of world.balls) if (!b.on) b.asleep = false; // let them settle on the new ground
    groundDirty = true;
    playDirty = true;
    frontDirty = true;
    staticDrawn = false;
    wakeLoop();
  }
  cleanups.push(onWallpaperChange(() => analyze()));

  // ── Resizing (debounced: a window drag fires many) ──
  let resizeTimer = 0;
  on(window, 'resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const nw = window.innerWidth;
      const nh = window.innerHeight;
      if (nw === vw && nh === vh && dprPlay === playDpr(perf.profile, screenDpr())) return;
      vw = nw;
      vh = nh;
      scale = Math.min(1.6, Math.max(0.6, Math.min(vw / 1440, vh / 900)));
      resizeLayers();
      updateLight();
      analyze(); // the crop of the wallpaper changed with the screen's shape
      rebuildTerrain();
      readLedges();
    }, 150);
  });
  cleanups.push(() => clearTimeout(resizeTimer));

  // ── Visibility: a hidden tab does nothing; coming back carries on without a jump ──
  on(document, 'visibilitychange', () => {
    if (document.hidden) {
      if (raf) cancelFrame(raf);
      raf = 0;
      last = 0;
      lastSky = 0;
      if (saveTimer) save();
    } else {
      readLedges();
      wakeLoop();
    }
  });
  on(window, 'pagehide', () => save());

  // ── Reduced motion ──
  const mq = reducedMotionQuery();
  if (mq) {
    const onMq = () => {
      mqReduced = mq.matches;
      reduced = mqReduced || forcedStill;
      publish();
      wakeLoop();
    };
    mq.addEventListener('change', onMq);
    cleanups.push(() => mq.removeEventListener('change', onMq));
  }

  // ── Input ──
  const input = attachInteractions({
    world,
    pointer,
    settings: () => ({ ...settings, ...playable() }),
    enabled: () => interactive && !suspended && !disposed,
    scale: () => scale,
    onChange: () => {
      playDirty = true;
      wakeLoop();
    },
  });
  cleanups.push(() => input.detach());

  // ── Commands from Settings (they've already changed the saved world) ──
  on(window, WINTER_COMMAND, (e) => {
    const name = e.detail?.name;
    if (name === 'clear-snow' || name === 'reset') {
      pack.clear();
      ledges.clear();
    }
    if (name === 'reset') pack.fresh();
    if (name === 'remove-snowman' || name === 'reset') world.clearBalls();
    groundDirty = true;
    frontDirty = true;
    staticDrawn = false;
    world.resettle();
    save();
    publish();
    wakeLoop();
  });

  // ── What the desktop's accessories row and the island can do ──
  taken.controller = true;
  setWinterController({
    setDress(key, value) {
      world.setDress({ [key]: value });
      playDirty = true;
      wakeLoop();
    },
    poke() {
      const man = world.snowman();
      if (man) world.poke(man.head, man.head.x - 1);
      wakeLoop();
    },
  });

  // ── Start: the saved world (iWebDB's copy), then the wallpaper ──
  loadWorld().catch(() => null).then((saved) => {
    if (disposed) return;
    restored = true;
    if (!saved) {
      pack.fresh();
      return;
    }
    if (saved.snow) {
      pack.restore(saved.snow);
      // The Dock and widgets kept their snow too (as much as had settled by then).
      const kept = smooth(0.02, 0.5, pack.coverage) * 0.9;
      for (const l of ledges.list) l.amount = Math.max(l.amount, kept);
      frontDirty = true;
    } else pack.fresh();
    world.restore(saved.balls, { ...EMPTY_DRESS, ...saved.dress });
    world.resettle();
    groundDirty = true;
    staticDrawn = false;
    publish();
    wakeLoop();
  });
  analyze();
  readLedges();
  publish();
  wakeLoop();

  return {
    /** New settings (the engine keeps running). */
    update(next) {
      const prev = settings;
      settings = next;
      applyOpts();
      if (next.depth !== prev.depth) {
        flakes = makeFlakes(MAX_FLAKES, next.depth / 100);
        renderer.setFlakes(flakes);
      }
      if (next.quality !== prev.quality) {
        perf.setAuto(next.quality === 'auto');
        perf.set(next.quality === 'auto' ? perf.profile : next.quality);
        appliedProfile = perf.profile;
        resizeLayers();
      }
      if (next.terrain !== prev.terrain) rebuildTerrain();
      if (next.widgetSnow !== prev.widgetSnow) readLedges();
      if (!next.snowman && prev.snowman) world.knockDown();
      lastSky = 0;
      staticDrawn = false;
      playDirty = true;
      frontDirty = true;
      publish();
      wakeLoop();
    },
    dispose() {
      if (disposed) return;
      try {
        save();
      } catch (err) {
        // Whatever couldn't be saved, everything else is still given back.
        console.warn('[winter] Couldn’t save the snow scene:', err);
      }
      disposed = true;
      if (raf) cancelFrame(raf);
      raf = 0;
      settlePresence();
      for (const fn of cleanups.splice(0)) fn();
      renderer.dispose();
      for (const c of [sky.canvas, playCanvas, frontCanvas]) {
        c.width = 0;
        c.height = 0;
        c.remove();
      }
      releaseSprites();
      releaseFrontSprites();
      setWinterController(null);
      resetWinterStatus();
    },
    // For tests and diagnostics.
    get stats() {
      return {
        profile: perf.profile, renderer: renderer.kind, average: perf.average, running: Boolean(raf), balls: world.balls.length, stage: world.stage(),
        coverage: pack.coverage, drift: drift(), presence, density, interactive, accumulate, still: reduced, suspended,
        ledges: ledges.list.map((l) => ({ amount: l.amount, visible: l.visible, dock: l.dock })),
      };
    },
    /** The snow arrives over `ms`; resolves once it's all here. */
    show: (ms = 0) => setPresence(1, ms),
    /** The snow leaves over `ms`; resolves once it's gone (dispose gives everything back). */
    hide: (ms = 0) => setPresence(0, ms),
    setDensity(d) {
      densityTo = Math.min(1, Math.max(0, Number.isFinite(d) ? d : 1));
      if (reduced) density = densityTo;
      staticDrawn = false;
      wakeLoop();
    },
    setInteractive(on) {
      interactive = Boolean(on);
      if (!interactive) {
        input.cancel(); // a held snowball is let go where it is; an aim is dropped
        pointer.push = 0;
      }
      playDirty = true;
      wakeLoop();
    },
    setAllow(next) {
      allow = { ...allow, ...next };
      applyOpts();
      if (!allow.rolling && !allow.snowman && !allow.throwing) input.cancel();
      if (!allow.parting) pointer.push = 0;
      wakeLoop();
    },
    setAccumulate(on) {
      accumulate = Boolean(on);
    },
    setLook(next) {
      if (JSON.stringify(next ?? null) === JSON.stringify(look)) return;
      look = next ?? null;
      playDirty = true;
      wakeLoop();
    },
    setStill(on) {
      if (forcedStill === Boolean(on)) return;
      forcedStill = Boolean(on);
      reduced = mqReduced || forcedStill;
      if (reduced) {
        presence = presenceTo;
        density = densityTo;
        settlePresence();
      }
      staticDrawn = false;
      publish();
      wakeLoop();
    },
    suspend() {
      suspended = true;
      if (raf) cancelFrame(raf);
      raf = 0;
      last = 0;
      lastSky = 0;
    },
    resume() {
      if (!suspended) return;
      suspended = false;
      wakeLoop();
    },
    world,
    scene: () => scene,
    light: () => light,
    sizes: SIZES,
  };
}
