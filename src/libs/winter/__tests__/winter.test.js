import { describe, expect, it } from 'vitest';
import { normalizeWinter, normalizeWorld, WINTER_DEFAULTS, EMPTY_WORLD } from '../prefs.js';
import { COLS, buildTerrain, detectGround, isNearGround, sceneLight } from '../terrain.js';
import { DOWN, MIN_RUN, UP, coverField, coverSize, frontLight, glowAt, snowLight } from '../scene.js';
import { N, createSnowpack } from '../snowpack.js';
import { R_MAX, STEP, createWorld } from '../physics.js';
import { createPerformanceManager, initialProfile, canvasDpr } from '../quality.js';
import { createWind } from '../wind.js';
import { STRIDE, flakeAt, groundBytes, makeFlakes } from '../snowfall.js';
import { SNOW_EFFECTS, SNOW_INTERACTIONS, snowConfig } from '../effectConfig.js';

const VW = 1440;
const VH = 900;

function scene({ mode = 'bottom', snow = true } = {}) {
  const terrain = buildTerrain({ mode, vw: VW, vh: VH });
  const pack = createSnowpack();
  if (snow) pack.fresh();
  const world = createWorld();
  world.setSpace({ vw: VW, vh: VH, scale: 1, terrain, pack, maxDepth: 24 });
  return { terrain, pack, world };
}

const run = (world, seconds) => {
  for (let t = 0; t < seconds; t += STEP) world.step(STEP);
};

describe('settings and the saved world', () => {
  it('fills unknown or broken settings with defaults', () => {
    expect(normalizeWinter(null)).toBeNull();
    const s = normalizeWinter({ enabled: true, intensity: 'hail', wind: 500, quality: 'ultra', foreground: 'yes' });
    expect(s.enabled).toBe(true);
    expect(s.intensity).toBe(WINTER_DEFAULTS.intensity);
    expect(s.wind).toBe(100);
    expect(s.quality).toBe('ultra');
    expect(s.foreground).toBe(WINTER_DEFAULTS.foreground);
  });

  it('starts afresh from a corrupt or old saved world', () => {
    expect(normalizeWorld('nonsense')).toEqual(EMPTY_WORLD);
    expect(normalizeWorld({ v: 99, balls: [{ x: 0.5, r: 40 }] })).toEqual(EMPTY_WORLD);
    const w = normalizeWorld({ v: 1, balls: [{ x: 2, r: 80, on: -1 }, { x: 0.5, r: 'big' }, { x: 0.4, r: 50, on: 0 }, { x: 0.4, r: 60, on: 1 }], dress: { hat: true, cape: true }, snow: 'not base64!!' });
    expect(w.balls).toHaveLength(3);
    expect(w.balls[0].x).toBe(1);
    expect(w.balls[1].on).toBe(0);
    expect(w.balls[2].on).toBe(-1); // can't sit on a smaller ball
    expect(w.dress).toEqual({ eyes: false, nose: false, mouth: false, arms: false, scarf: false, hat: true });
    expect(w.snow).toBeNull();
  });

  it('never keeps a ball sitting on itself or a later ball', () => {
    const w = normalizeWorld({ v: 1, balls: [{ x: 0.2, r: 30, on: 1 }, { x: 0.2, r: 60, on: -1 }] });
    expect(w.balls[0].on).toBe(-1);
  });
});

describe('terrain', () => {
  // A sunset: a bright sky over a dark hill whose top follows a gentle curve.
  function hillImage(w, h) {
    const lum = new Float32Array(w * h);
    const line = (x) => 0.7 + 0.08 * Math.sin((x / w) * Math.PI * 2);
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) lum[y * w + x] = y / h > line(x) ? 0.12 : 0.85 - 0.3 * (y / h);
    }
    return { lum, line };
  }

  it('finds a hill’s line against the sky', () => {
    const w = 160;
    const h = 100;
    const { lum, line } = hillImage(w, h);
    const ground = detectGround(lum, w, h);
    expect(ground).not.toBeNull();
    expect(ground).toHaveLength(COLS);
    for (let i = 4; i < COLS - 4; i += 8) {
      expect(Math.abs(ground[i] - line((i / (COLS - 1)) * (w - 1)))).toBeLessThan(0.04);
    }
  });

  it('tells the near ground from a far horizon', () => {
    expect(isNearGround(null)).toBe(false);
    expect(isNearGround(new Float32Array(COLS).fill(0.8))).toBe(true);
    expect(isNearGround(new Float32Array(COLS).fill(0.6))).toBe(false);
  });

  it('finds no ground in an image without one', () => {
    const w = 160;
    const h = 100;
    const lum = Float32Array.from({ length: w * h }, (_, i) => 0.5 + 0.02 * Math.sin(i));
    expect(detectGround(lum, w, h)).toBeNull();
  });

  it('keeps a person’s legs or a post out of the ground line', () => {
    const w = 160;
    const h = 100;
    const { lum, line } = hillImage(w, h);
    for (let x = 70; x < 74; x += 1) for (let y = 20; y < h; y += 1) lum[y * w + x] = 0.08; // a post
    const ground = detectGround(lum, w, h);
    expect(ground).not.toBeNull();
    const i = Math.round((72 / (w - 1)) * (COLS - 1));
    expect(Math.abs(ground[i] - line(72))).toBeLessThan(0.05);
  });

  it('follows the wallpaper’s ground, or drifts along the bottom of the screen', () => {
    const bottom = buildTerrain({ mode: 'bottom', vw: VW, vh: VH });
    expect(bottom.fromWallpaper).toBe(false);
    for (let x = 0; x <= VW; x += 60) {
      expect(bottom.y(x)).toBeGreaterThan(VH * 0.96);
      expect(bottom.y(x)).toBeLessThan(VH);
    }
    expect(bottom.y(10)).toBeLessThan(bottom.y(VW / 2) + 1); // banked up toward the corners
    const fallback = buildTerrain({ mode: 'auto', ground: null, vw: VW, vh: VH });
    expect(fallback.fromWallpaper).toBe(false);
    expect(fallback.y(300)).toBeCloseTo(bottom.y(300));
    const near = new Float32Array(COLS).fill(0.85);
    const auto = buildTerrain({ mode: 'auto', ground: near, vw: VW, vh: VH });
    expect(auto.fromWallpaper).toBe(true);
    expect(auto.y(700)).toBeCloseTo(VH * 0.85);
    expect(auto.slope(700)).toBeCloseTo(0);
    // A narrow rise is kept below the clock; a horizon high up is the far ground.
    near.fill(0.3, 0, 10);
    expect(buildTerrain({ mode: 'auto', ground: near, vw: VW, vh: VH }).y(0)).toBeCloseTo(VH * 0.66);
    const horizon = new Float32Array(COLS).fill(0.55);
    expect(buildTerrain({ mode: 'auto', ground: horizon, vw: VW, vh: VH }).fromWallpaper).toBe(false);
  });

  it('dims snow for a dark scene', () => {
    expect(sceneLight(0.05)).toBeLessThan(0.6);
    expect(sceneLight(0.6)).toBe(1);
  });
});

describe('snow on the wallpaper', () => {
  // A bright sky with a dark box in it, a thin dark branch, and a pale shape on the bright sky.
  const W = 120;
  const H = 90;
  function picture() {
    const lum = new Float32Array(W * H).fill(0.8);
    for (let y = 40; y < 70; y += 1) for (let x = 20; x < 60; x += 1) lum[y * W + x] = 0.1; // the box
    for (let y = 20; y < 23; y += 1) for (let x = 70; x < 110; x += 1) lum[y * W + x] = 0.1; // the branch
    for (let y = 60; y < 80; y += 1) for (let x = 75; x < 110; x += 1) lum[y * W + x] = 0.72; // pale
    return lum;
  }
  const field = coverField(picture(), W, H);
  // Signed distance (texels) from the edge above, down the column (< 0: above it in the sky).
  const dist = (x, y, f = field, w = W) => {
    const v = f[(y * w + x) * 4];
    return v === 255 ? Infinity : (v / 254) * (UP + DOWN) - UP;
  };
  const strength = (x, y) => field[(y * W + x) * 4 + 1];

  it('settles on the top of a dark shape under open sky', () => {
    expect(Math.abs(dist(40, 40) - 0.5)).toBeLessThan(0.3); // its top edge is between rows 39 and 40
    expect(Math.abs(dist(40, 39) + 0.5)).toBeLessThan(0.3); // room above for its rounded top
    expect(Math.abs(dist(40, 46) - 6.5)).toBeLessThan(0.3);
    expect(strength(40, 40)).toBeGreaterThan(150);
  });

  it('never settles on a shape’s sides or underside, or deep inside it', () => {
    expect(dist(10, 55)).toBe(Infinity); // sky to the left
    expect(dist(40, 75)).toBe(Infinity); // sky below
    expect(dist(40, 40 + DOWN + 4)).toBe(Infinity); // too far below the top
    expect(dist(40, 40 - UP - 3)).toBe(Infinity);
  });

  it('never hangs below a thin branch', () => {
    expect(dist(90, 20)).toBeLessThan(1);
    for (let y = 24; y < 40; y += 1) expect(dist(90, y)).toBe(Infinity);
  });

  it('leaves pale shapes on a bright sky alone', () => {
    for (let y = 58; y < 70; y += 1) expect(strength(92, y)).toBe(0);
  });

  it('follows a sloping edge without a break', () => {
    // A dark slope, anti-aliased as a photograph's would be.
    const lum = new Float32Array(W * H);
    const line = (x) => 30 + 0.3 * x;
    for (let y = 0; y < H; y += 1) {
      for (let x = 0; x < W; x += 1) {
        const cover = Math.min(1, Math.max(0, y + 1 - line(x)));
        lum[y * W + x] = 0.8 - 0.7 * cover;
      }
    }
    const f = coverField(lum, W, H);
    let prev = null;
    for (let x = 6; x < 100; x += 1) {
      const y = Math.round(line(x));
      const d = dist(x, y, f);
      expect(d).not.toBe(Infinity);
      const edge = y + 0.5 - d;
      expect(Math.abs(edge - line(x))).toBeLessThan(0.8);
      if (prev !== null) expect(Math.abs(edge - prev)).toBeLessThan(1.05);
      prev = edge;
    }
  });

  it('leaves short dashes bare, and rounds off the ends of a cap', () => {
    const lum = new Float32Array(W * H).fill(0.8);
    for (let y = 30; y < 34; y += 1) for (let x = 20; x < 20 + MIN_RUN - 3; x += 1) lum[y * W + x] = 0.1; // a dash
    for (let y = 60; y < 64; y += 1) for (let x = 20; x < 100; x += 1) lum[y * W + x] = 0.1; // a ledge
    const f = coverField(lum, W, H);
    const s = (x, y) => f[(y * W + x) * 4 + 1];
    for (let x = 16; x < 28; x += 1) for (let y = 26; y < 36; y += 1) expect(dist(x, y, f)).toBe(Infinity);
    const middle = s(60, 60);
    expect(middle).toBeGreaterThan(150);
    expect(s(20, 60)).toBeLessThan(middle * 0.6);
    expect(s(99, 60)).toBeLessThan(middle * 0.6);
    expect(s(22, 60)).toBeGreaterThan(s(20, 60));
  });

  it('keeps snowballs white, even under a deep orange sky', () => {
    // A sunset glow: orange above, dark ground below.
    const glow = { w: 4, h: 4, data: new Uint8Array(64) };
    for (let i = 0; i < 16; i += 1) glow.data.set(i < 12 ? [240, 130, 50, 255] : [30, 20, 15, 255], i * 4);
    const { key, fill } = frontLight(glow, [1, 1, 1], 1);
    const luma = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
    expect(luma(key)).toBeGreaterThan(0.85);
    expect(Math.min(...key) / Math.max(...key)).toBeGreaterThan(0.7); // a warm white, not orange
    expect(luma(fill)).toBeLessThan(luma(key));
    expect(fill[2]).toBeGreaterThanOrEqual(fill[0] - 0.1); // shade goes cool, not brown
    const night = frontLight(glow, [1, 1, 1], 0.2);
    expect(luma(night.key)).toBeLessThan(luma(key));
  });

  it('sizes the field for the screen', () => {
    expect(coverSize(1536, 725)).toEqual({ w: 640, h: 302 });
    expect(coverSize(400, 800).w).toBe(320);
    expect(coverSize(5120, 1440).w).toBe(800);
  });

  it('lights snow by the sky above it, never black', () => {
    const glow = { w: 2, h: 1, data: new Uint8Array([255, 128, 0, 255, 0, 0, 0, 255]) };
    const sky = glowAt(glow, 0, 0, 200, 100).slice();
    expect(sky[0]).toBeGreaterThan(sky[2]);
    const lit = snowLight(sky, [1, 1, 1], 1);
    const dark = snowLight([0, 0, 0], [1, 1, 1], 0.55);
    for (let c = 0; c < 3; c += 1) {
      expect(lit[c]).toBeLessThanOrEqual(1);
      expect(dark[c]).toBeGreaterThan(0.15);
      expect(lit[c]).toBeGreaterThan(dark[c]);
    }
  });

  it('packs the ground for the renderer: snow depth and the ground’s height', () => {
    const { terrain, pack } = scene();
    const bytes = groundBytes(pack, terrain, VW, VH);
    expect(bytes.length).toBe(N * 4);
    const y = ((bytes[4 * 10 + 1] << 8) | bytes[4 * 10 + 2]) / 65535;
    expect(y * VH).toBeCloseTo(terrain.y((10 / (N - 1)) * VW), 0);
    expect(bytes[4 * 10]).toBe(Math.round(pack.depth[10] * 255));
  });
});

describe('snow on the ground', () => {
  it('settles gradually, up to a limit', () => {
    const pack = createSnowpack();
    pack.fresh();
    const start = pack.coverage;
    pack.grow(10, 'moderate', 1);
    expect(pack.coverage).toBeGreaterThan(start);
    expect(pack.coverage - start).toBeLessThan(0.05);
    for (let i = 0; i < 400; i += 1) pack.grow(5, 'blizzard', 2);
    expect(pack.coverage).toBeLessThanOrEqual(1);
    expect(Math.max(...pack.depth)).toBeLessThanOrEqual(1);
  });

  it('is uneven, not a flat band', () => {
    const pack = createSnowpack();
    pack.fresh();
    expect(Math.max(...pack.depth) - Math.min(...pack.depth)).toBeGreaterThan(0.03);
  });

  it('a rolling ball leaves a track, and a splat a mound', () => {
    const pack = createSnowpack();
    pack.fresh();
    const before = pack.at(700, VW);
    const found = pack.dig(700, 20, 40, VW);
    expect(found).toBeGreaterThan(0.2);
    expect(pack.at(700, VW)).toBeLessThan(before);
    expect(pack.at(200, VW)).toBeGreaterThan(pack.at(700, VW));
    const mound = pack.at(300, VW);
    pack.heap(300, 20, 0.1, VW);
    expect(pack.at(300, VW)).toBeGreaterThan(mound);
  });

  it('saves compactly and restores', () => {
    const pack = createSnowpack();
    pack.fresh();
    pack.dig(500, 30, 80, VW);
    const saved = pack.serialize();
    expect(saved.length).toBeLessThan(400);
    const again = createSnowpack();
    again.restore(saved);
    for (let i = 0; i < N; i += 17) expect(again.depth[i]).toBeCloseTo(pack.depth[i], 2);
    const broken = createSnowpack();
    broken.restore('AAAA'); // wrong length: a fresh cover instead
    expect(broken.coverage).toBeGreaterThan(0.2);
  });
});

describe('snowball physics', () => {
  it('rolls with momentum, slows by itself and comes to rest on the ground', () => {
    const { world, terrain } = scene();
    const b = world.addBall(300);
    b.vx = 500;
    run(world, 0.2);
    expect(b.x).toBeGreaterThan(330);
    expect(b.av).toBeGreaterThan(0); // rolling, not sliding
    run(world, 8);
    expect(b.asleep).toBe(true);
    expect(b.vx).toBe(0);
    expect(Math.abs(b.y + b.r - world.surface(b.x))).toBeLessThan(1);
    expect(b.y + b.r).toBeLessThanOrEqual(terrain.y(b.x) + 0.5);
  });

  it('gathers snow as it rolls, and only up to a limit', () => {
    const { world } = scene();
    const b = world.addBall(200);
    const r0 = b.r;
    for (let k = 0; k < 6; k += 1) {
      b.vx = k % 2 ? -700 : 700;
      b.asleep = false;
      run(world, 1.6);
    }
    expect(b.r).toBeGreaterThan(r0 + 15);
    for (let k = 0; k < 200; k += 1) {
      b.vx = k % 2 ? -800 : 800;
      b.asleep = false;
      run(world, 0.8);
    }
    expect(b.r).toBeLessThanOrEqual(R_MAX + 0.5);
  });

  it('gathers nothing where there is no snow', () => {
    const { world } = scene({ snow: false });
    const b = world.addBall(200);
    const r0 = b.r;
    b.vx = 700;
    run(world, 1.5);
    expect(b.r - r0).toBeLessThan(6); // packed snow under the surface only: a little
  });

  it('is pulled by a spring when dragged: it lags behind the pointer and keeps its momentum', () => {
    const { world } = scene();
    const b = world.addBall(400, 56);
    world.grab(b, 400, 500);
    world.drag(700, 500);
    world.step(STEP);
    world.step(STEP);
    expect(b.x).toBeLessThan(450); // not at the pointer
    run(world, 0.4);
    const vx = b.vx;
    expect(vx).toBeGreaterThan(0);
    world.release();
    world.step(STEP);
    expect(b.vx).toBeGreaterThan(0); // momentum kept
  });

  it('collides: a rolling ball pushes another along', () => {
    const { world } = scene();
    const a = world.addBall(400, 40);
    const b = world.addBall(520, 40);
    a.vx = 900;
    run(world, 0.5);
    expect(b.x).toBeGreaterThan(530);
    expect(a.x).toBeLessThan(b.x);
  });

  it('stacks a smaller ball dropped on a larger one, and three make a snowman', () => {
    const { world } = scene();
    const base = world.addBall(700, 85);
    const middle = world.addBall(300, 55);
    const head = world.addBall(1100, 38);
    run(world, 1);
    expect(world.stage()).toBe('base');
    middle.x = 705;
    middle.y = base.y - base.r - middle.r - 30;
    middle.asleep = false;
    run(world, 1.5);
    expect(middle.on).toBe(base);
    expect(world.stage()).toBe('middle');
    // Two balls already make a little snowman, his face on the top one.
    expect(world.snowman()).toEqual({ base, middle: base, head: middle, small: true });
    expect(Math.abs(middle.x - base.x)).toBeLessThan(2); // eased onto the centre
    head.x = 700;
    head.y = middle.y - middle.r - head.r - 30;
    head.asleep = false;
    run(world, 1.5);
    expect(world.snowman()).toEqual({ base, middle, head, small: false });
    expect(world.stage()).toBe('complete');
    // Stable: still standing a while later.
    run(world, 3);
    expect(world.stage()).toBe('complete');
  });

  it('won’t stack a larger ball on a smaller one', () => {
    const { world } = scene();
    const small = world.addBall(700, 30);
    const big = world.addBall(300, 56);
    run(world, 0.5);
    big.x = 700;
    big.y = small.y - small.r - big.r - 10;
    big.asleep = false;
    run(world, 2);
    expect(big.on).toBeNull();
  });

  function snowman() {
    const s = scene();
    const { world } = s;
    const base = world.addBall(700, 55);
    const middle = world.addBall(700, 38);
    const head = world.addBall(700, 25);
    middle.on = base;
    head.on = middle;
    run(world, 0.5);
    world.setDress({ eyes: true, nose: true, hat: true, scarf: true, arms: true, mouth: true });
    return { ...s, base, middle, head };
  }

  it('a thrown snowball knocks the hat off', () => {
    const { world, head } = snowman();
    world.throwBall(head.x - 200, head.y - head.r - 30, 900, 0);
    run(world, 0.5);
    expect(world.dress.hat).toBe(false);
    expect(world.pieces.some((p) => p.kind === 'hat')).toBe(true);
    expect(world.stage()).toBe('complete'); // just the hat
  });

  it('breaks into its snowballs, and is cleared away', () => {
    const { world } = snowman();
    world.knockDown();
    run(world, 2);
    expect(world.snowman()).toBeNull();
    expect(world.balls.every((b) => !b.on)).toBe(true);
    expect(world.dress.hat).toBe(false);
    world.clearBalls();
    expect(world.balls).toHaveLength(0);
    expect(world.stage()).toBe('none');
  });

  it('keeps its accessories when a ball is lifted off by hand', () => {
    const { world, head, middle } = snowman();
    world.grab(head, head.x, head.y - 100);
    expect(world.dress.hat).toBe(true);
    expect(world.snowman()).toMatchObject({ small: true, head: middle }); // a little snowman is left
  });

  it('lifts a ball across and lets it settle on top', () => {
    const { world } = scene();
    const base = world.addBall(900, 55);
    const middle = world.addBall(400, 38);
    run(world, 1);
    expect(world.liftOnto(middle)).toBe(true);
    run(world, 3);
    expect(middle.on).toBe(base);
  });

  it('saves and restores a snowman, across a different screen size', () => {
    const { world } = snowman();
    const saved = world.serialize();
    expect(saved.map((b) => b.on)).toEqual([-1, 0, 1]);
    const next = createWorld();
    const terrain = buildTerrain({ mode: 'bottom', vw: 1920, vh: 1080 });
    next.setSpace({ vw: 1920, vh: 1080, scale: 1.2, terrain, pack: null, maxDepth: 24 });
    next.restore(saved, { hat: true });
    expect(next.snowman()).not.toBeNull();
    expect(next.balls[0].x).toBeCloseTo((700 / VW) * 1920, 0);
    expect(next.balls[0].r).toBeCloseTo(55 * 1.2, 0);
    expect(next.dress.hat).toBe(true);
  });

  it('shrinks snowballs saved before the size limit, keeping their proportions', () => {
    const next = createWorld();
    next.setSpace({ vw: VW, vh: VH, scale: 1, terrain: buildTerrain({ mode: 'bottom', vw: VW, vh: VH }), pack: null, maxDepth: 24 });
    next.restore([{ x: 0.5, r: 95, on: -1 }, { x: 0.5, r: 65, on: 0 }], {});
    expect(next.balls[0].r).toBeLessThanOrEqual(R_MAX + 0.01);
    expect(next.balls[1].r / next.balls[0].r).toBeCloseTo(65 / 95, 2);
    expect(next.balls[1].on).toBe(next.balls[0]);
  });

  it('breaks apart when flung hard into the side of the screen', () => {
    const { world } = scene();
    const b = world.addBall(VW - 150, 40);
    run(world, 0.3);
    b.vx = 1800;
    b.asleep = false;
    run(world, 0.3);
    expect(world.balls).not.toContain(b);
    expect(world.debrisAlive).toBeGreaterThan(20);
  });

  it('loses a little snow when knocked into the side, but holds together', () => {
    const { world } = scene();
    const b = world.addBall(VW - 120, 40);
    run(world, 0.3);
    const r0 = b.r;
    b.vx = 600;
    b.asleep = false;
    run(world, 0.4);
    expect(world.balls).toContain(b);
    expect(b.r).toBeLessThan(r0);
    expect(b.vx).toBeLessThan(200); // packed snow doesn't bounce
  });

  it('breaks when it lands hard, and what stood on it falls off', () => {
    const { world } = scene();
    const base = world.addBall(700, 50);
    const top = world.addBall(700, 30);
    top.on = base;
    run(world, 0.3);
    base.y = 100;
    base.vy = 1600;
    base.asleep = false;
    run(world, 0.6);
    expect(world.balls).not.toContain(base);
    expect(top.on).toBeNull();
  });

  it('stops moving, so the scene can stop stepping', () => {
    const { world } = scene();
    world.addBall(500);
    run(world, 2);
    expect(world.active).toBe(false);
  });

  it('keeps no more snowballs and throws than its limits', () => {
    const { world } = scene();
    for (let i = 0; i < 20; i += 1) world.addBall(100 + i * 60);
    expect(world.balls.length).toBe(8);
    for (let i = 0; i < 20; i += 1) world.throwBall(100, 100, 100, 0);
    expect(world.projectiles.length).toBeLessThanOrEqual(6);
  });
});

describe('quality and wind', () => {
  it('starts from the device’s pixels and WebGL', () => {
    expect(initialProfile({ width: 1440, height: 900, dpr: 2 })).toBe('high');
    expect(initialProfile({ width: 3840, height: 2160, dpr: 2 })).toBe('balanced');
    expect(initialProfile({ width: 1440, height: 900, webgl: false })).toBe('low');
    expect(canvasDpr('balanced', 3)).toBe(1.25);
    expect(canvasDpr('high', 1)).toBe(1);
  });

  it('steps down when frames run long, and not for a hidden tab’s gap', () => {
    const perf = createPerformanceManager({ profile: 'high', auto: true });
    expect(perf.sample(5000)).toBeNull();
    let change = null;
    for (let i = 0; i < 200 && !change; i += 1) change = perf.sample(70);
    expect(change).toBe('down');
    expect(perf.profile).toBe('balanced');
    const manual = createPerformanceManager({ profile: 'high', auto: false });
    for (let i = 0; i < 200; i += 1) manual.sample(70);
    expect(manual.profile).toBe('high');
  });

  it('changes smoothly, never jumping frame to frame', () => {
    const wind = createWind(3);
    let prev = wind.value;
    let prevDrift = wind.drift;
    for (let i = 0; i < 30 * 60; i += 1) {
      wind.step(1 / 30, 0.6, 'blizzard', 1);
      expect(Math.abs(wind.value - prev)).toBeLessThan(25);
      expect(Math.abs(wind.drift - prevDrift)).toBeLessThan(30);
      prev = wind.value;
      prevDrift = wind.drift;
    }
  });
});

describe('falling snow', () => {
  it('gives each flake its own depth, speed and size', () => {
    const f = makeFlakes(300, 0.6);
    const speeds = new Set();
    let near = 0;
    for (let i = 0; i < 300; i += 1) {
      speeds.add(Math.round(f[i * STRIDE + 4]));
      if (f[i * STRIDE + 2] > 0.9) near += 1;
    }
    expect(speeds.size).toBeGreaterThan(40);
    expect(near).toBeGreaterThan(3);
    expect(near).toBeLessThan(60); // mostly far away
  });

  it('moves continuously with the clocks (no jumps when the wind changes)', () => {
    const f = makeFlakes(10, 0.6);
    const u = { w: VW, h: VH, scale: 1, time: 10, fall: 10, drift: 100, pointer: [-999, -999, 0], pvel: [0, 0], haze: 0.5 };
    const a = flakeAt(f, 0, u, [0, 0, 0, 0, 0]).slice();
    const b = flakeAt(f, 0, { ...u, time: 10.033, fall: 10.033, drift: 101 }, [0, 0, 0, 0, 0]);
    expect(Math.abs(b[0] - a[0])).toBeLessThan(6);
    expect(b[1]).toBeGreaterThan(a[1] - 0.001);
    expect(b[1] - a[1]).toBeLessThan(6);
  });

  it('parts around the pointer', () => {
    const f = makeFlakes(1, 1);
    const u = { w: VW, h: VH, scale: 1, time: 1, fall: 1, drift: 0, pointer: [-999, -999, 0], pvel: [0, 0], haze: 0 };
    const at = flakeAt(f, 0, u, [0, 0, 0, 0, 0]).slice();
    const pushed = flakeAt(f, 0, { ...u, pointer: [at[0] + 20, at[1], 1] }, [0, 0, 0, 0, 0]);
    expect(pushed[0]).toBeLessThan(at[0] - 5); // pushed away from the pointer on its right
  });
});

describe('the snow as a seasonal effect', () => {
  const ALL = ['snow-parting', 'cursor-wind', 'snow-brushing', 'snowball-rolling', 'snowman-building', 'snowball-throwing'];

  it('gives the engine what the experiences ask for', () => {
    const c = snowConfig({ effects: SNOW_EFFECTS, interactions: ALL, visual: { snowman: { hat: 'santa' } }, level: 1, quality: 'low', settings: { intensity: 'heavy', quality: 'ultra' } });
    expect(c.settings).toEqual({ intensity: 'heavy', quality: 'low' }); // the Seasonal Engine's quality, for every effect
    expect(c).toMatchObject({ accumulate: true, density: 1, look: { hat: 'santa' }, animations: true });
    expect(Object.values(c.allow).every(Boolean)).toBe(true);
  });

  it('thickens with the experience’s level, and settles only when asked', () => {
    expect(snowConfig({ effects: ['snowfall'], level: 0.4 }).density).toBeCloseTo(0.73);
    expect(snowConfig({ effects: ['snowfall'], level: 0.4 }).accumulate).toBe(false);
    expect(snowConfig({ effects: ['snow-accumulation'] }).density).toBe(0); // lying snow, none falling
    expect(snowConfig({ effects: ['snowfall'], level: NaN }).density).toBe(1);
  });

  it('offers only the interactions that are on', () => {
    const c = snowConfig({ effects: SNOW_EFFECTS, interactions: ['snowball-rolling', 'cursor-wind'] });
    expect(c.allow).toEqual({ parting: false, wind: true, brushing: false, rolling: true, snowman: false, throwing: false });
    expect(Object.values(snowConfig({ effects: SNOW_EFFECTS }).allow).some(Boolean)).toBe(false);
    expect(SNOW_INTERACTIONS).toEqual(ALL);
  });

  it('can hold still', () => {
    expect(snowConfig({ effects: SNOW_EFFECTS, animations: false }).animations).toBe(false);
  });
});

describe('quality: Automatic or chosen', () => {
  it('stops adapting once a quality is chosen, and starts again on Automatic', () => {
    const perf = createPerformanceManager({ profile: 'balanced', auto: true });
    expect(perf.auto).toBe(true);
    perf.setAuto(false);
    for (let i = 0; i < 500; i += 1) expect(perf.sample(200)).toBeNull(); // slow frames, but it was chosen
    expect(perf.profile).toBe('balanced');
    perf.setAuto(true);
    let change = null;
    for (let i = 0; i < 500 && !change; i += 1) change = perf.sample(200);
    expect(change).toBe('down');
  });
});
