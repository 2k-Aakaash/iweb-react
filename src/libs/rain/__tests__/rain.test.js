// The rain's pure parts: its config from the Seasonal Engine, its settings, quality, the drops,
// the weather and the drops on the glass. No browser: everything here is plain data and typed
// arrays, seeded, so every run is the same.
import { describe, expect, it } from 'vitest';
import { RAIN_AUTO_CEILING, RAIN_EFFECTS, RAIN_FRAME_RATES, rainConfig } from '../effectConfig.js';
import { RAIN_DEFAULTS, RAIN_INTENSITIES, normalizeRain } from '../prefs.js';
import { CANVAS_PROFILES, INTENSITY, MAX_DROPS, MAX_GLASS, MAX_SPELL, ORDER, PROFILES, areaFactor, canvasDpr, dropCount, glassCount, initialProfile, profileOf } from '../quality.js';
import { DEPTHS, REF_HEIGHT, createRainfall, depthOf, rainScale } from '../rainfall.js';
import { FLASH_GAP, createWeather } from '../weather.js';
import { GLASS_STATES, createGlass } from '../glass.js';

const VW = 1440;
const VH = 900;
const DT = 1 / 30;

describe('the rain as an effect', () => {
  it('draws rainfall, an overcast sky, drops on the glass and distant lightning', () => {
    expect(RAIN_EFFECTS).toEqual(['rainfall', 'overcast', 'drops-on-glass', 'distant-lightning']);
    expect(RAIN_FRAME_RATES).toEqual({ low: 24, balanced: 30, high: 30, ultra: 60 });
    expect(RAIN_AUTO_CEILING).toBe('high');
  });

  it('turns what the experiences ask for into its config (plain data)', () => {
    const cfg = rainConfig({ effects: RAIN_EFFECTS, level: 1, quality: 'auto', animations: true, settings: RAIN_DEFAULTS });
    expect(cfg).toEqual({ quality: 'auto', intensity: 'moderate', wind: 0.3, paused: false, rain: 1, overcast: 1, drops: true, lightning: false, animations: true });
    expect(JSON.parse(JSON.stringify(cfg))).toEqual(cfg);
  });

  it('rains more lightly while an experience settles in, and not at all when no rainfall is asked for', () => {
    expect(rainConfig({ effects: RAIN_EFFECTS, level: 0 }).rain).toBeCloseTo(0.6);
    expect(rainConfig({ effects: RAIN_EFFECTS, level: 0.5 }).rain).toBeCloseTo(0.8);
    expect(rainConfig({ effects: ['overcast'], level: 1 }).rain).toBe(0);
    expect(rainConfig({ effects: ['rainfall'], level: 1 }).overcast).toBe(0);
  });

  it('follows the user’s switches: the overcast sky, the drops on the glass, lightning and pausing', () => {
    const off = rainConfig({ effects: RAIN_EFFECTS, settings: { ...RAIN_DEFAULTS, overcast: false, drops: false, lightning: false, paused: true, wind: 80, intensity: 'heavy' } });
    expect(off).toMatchObject({ overcast: 0, drops: false, lightning: false, paused: true, wind: 0.8, intensity: 'heavy' });
    // Lightning comes only when an experience asks for it and the user has it on.
    expect(rainConfig({ effects: RAIN_EFFECTS, settings: { ...RAIN_DEFAULTS, lightning: true } }).lightning).toBe(true);
    expect(rainConfig({ effects: ['rainfall'], settings: { ...RAIN_DEFAULTS, lightning: true } }).lightning).toBe(false);
    // With no settings yet (none stored), the defaults.
    expect(rainConfig({ effects: RAIN_EFFECTS, settings: null })).toMatchObject({ intensity: 'moderate', wind: 0.3, drops: true, lightning: false });
  });

  it('holds still when animations are off', () => {
    expect(rainConfig({ effects: RAIN_EFFECTS, animations: false }).animations).toBe(false);
  });
});

describe('the rain’s settings', () => {
  it('fills unknown or broken settings with their defaults', () => {
    expect(normalizeRain(null)).toBeNull();
    expect(normalizeRain([])).toBeNull();
    expect(normalizeRain({})).toEqual(RAIN_DEFAULTS);
    expect(normalizeRain({ intensity: 'monsoon', wind: 'gusty', overcast: 'yes', drops: 0, lightning: null, paused: 1 })).toEqual(RAIN_DEFAULTS);
    expect(normalizeRain({ wind: 140 }).wind).toBe(100);
    expect(normalizeRain({ wind: -3 }).wind).toBe(0);
    expect(normalizeRain({ wind: 33.6 }).wind).toBe(34);
    expect(normalizeRain({ intensity: 'heavy', lightning: true, extra: 1 })).toEqual({ ...RAIN_DEFAULTS, intensity: 'heavy', lightning: true });
  });

  it('are a drizzle, light, moderate or heavy rain, with lightning off until it’s chosen', () => {
    // Four, as the snow has: Control Center's segmented control has four places.
    expect(RAIN_INTENSITIES.map((i) => i.id)).toEqual(['drizzle', 'light', 'moderate', 'heavy']);
    expect(normalizeRain({ intensity: 'drizzle' }).intensity).toBe('drizzle');
    expect(RAIN_DEFAULTS).toMatchObject({ intensity: 'moderate', overcast: true, drops: true, lightning: false, paused: false });
  });
});

describe('quality', () => {
  it('has the four levels the frame budget uses, for each renderer, each heavier than the last', () => {
    expect(ORDER).toEqual(['low', 'balanced', 'high', 'ultra']);
    for (const table of [PROFILES, CANVAS_PROFILES]) {
      for (let i = 1; i < ORDER.length; i += 1) {
        const [a, b] = [table[ORDER[i - 1]], table[ORDER[i]]];
        expect(b.drops).toBeGreaterThan(a.drops);
        expect(b.glass).toBeGreaterThanOrEqual(a.glass);
        expect(b.dpr).toBeGreaterThanOrEqual(a.dpr);
        expect(b.fps).toBeGreaterThanOrEqual(a.fps);
      }
      expect(table.low.glass).toBe(0); // no drops on the glass at Low
    }
    for (const id of ORDER) expect(PROFILES[id].fps).toBe(RAIN_FRAME_RATES[id]);
    expect(profileOf('webgl', 'high')).toBe(PROFILES.high);
    expect(profileOf('canvas', 'high')).toBe(CANVAS_PROFILES.high);
    expect(profileOf('webgl', 'nonsense')).toBe(PROFILES.balanced);
  });

  it('asks less of Canvas 2D, which costs more per drop and per pixel (measured), and never 60 frames a second', () => {
    for (const id of ORDER) {
      expect(CANVAS_PROFILES[id].drops).toBeLessThan(PROFILES[id].drops);
      expect(CANVAS_PROFILES[id].dpr).toBeLessThanOrEqual(PROFILES[id].dpr);
      expect(CANVAS_PROFILES[id].fps).toBeLessThanOrEqual(Math.min(30, RAIN_FRAME_RATES[id]));
      expect(CANVAS_PROFILES[id].glass).toBe(PROFILES[id].glass);
    }
  });

  it('starts Automatic from the screen’s pixels, and lower without WebGL', () => {
    expect(initialProfile({ width: 1536, height: 725, dpr: 1.25 })).toBe('high');
    expect(initialProfile({ width: 3840, height: 2160, dpr: 1 })).toBe('high');
    expect(initialProfile({ width: 3840, height: 2160, dpr: 2 })).toBe('balanced');
    expect(initialProfile({ width: 1536, height: 725, dpr: 1.25, webgl: false })).toBe('balanced');
  });

  it('draws at the profile’s pixel ratio, never above the screen’s', () => {
    expect(canvasDpr('webgl', 'low', 2)).toBe(1);
    expect(canvasDpr('webgl', 'high', 2)).toBe(1.25);
    expect(canvasDpr('webgl', 'high', 1)).toBe(1);
    expect(canvasDpr('webgl', 'ultra', 1.25)).toBe(1.25);
    expect(canvasDpr('webgl', 'ultra', 0)).toBe(1);
    expect(canvasDpr('canvas', 'high', 2)).toBe(1); // Canvas 2D at the screen's CSS pixels…
    expect(canvasDpr('canvas', 'ultra', 2)).toBe(1.25); // …but at Ultra
  });

  it('asks for as many drops as the screen, the rainfall and the weather say, within its arrays', () => {
    const at = (profile, o = {}, kind = 'webgl') => dropCount(kind, profile, { vw: VW, vh: VH, intensity: 'moderate', amount: 1, spell: 1, ...o });
    expect(at('high')).toBe(Math.round(PROFILES.high.drops * INTENSITY.moderate));
    expect(at('high', {}, 'canvas')).toBe(Math.round(CANVAS_PROFILES.high.drops * INTENSITY.moderate));
    expect(at('high', { intensity: 'heavy' })).toBeGreaterThan(at('high'));
    expect(at('high', { intensity: 'light' })).toBeLessThan(at('high'));
    expect(at('high', { intensity: 'drizzle' })).toBeLessThan(at('high', { intensity: 'light' }));
    for (const { id } of RAIN_INTENSITIES) expect(INTENSITY[id]).toBeGreaterThan(0); // each setting has its share
    // Fewer drops gather on the glass in lighter rain, and none at Low.
    expect(glassCount('webgl', 'high', 'drizzle')).toBeLessThan(glassCount('webgl', 'high', 'light'));
    expect(glassCount('webgl', 'high', 'light')).toBeLessThan(glassCount('webgl', 'high', 'moderate'));
    expect(glassCount('webgl', 'high', 'heavy')).toBe(PROFILES.high.glass);
    expect(glassCount('canvas', 'high', 'heavy')).toBe(CANVAS_PROFILES.high.glass);
    expect(glassCount('webgl', 'low', 'heavy')).toBe(0);
    expect(at('low')).toBeLessThan(at('balanced'));
    expect(at('high', { spell: 1.3 })).toBeGreaterThan(at('high'));
    expect(at('high', { amount: 0 })).toBe(0);
    // A bigger screen gets more drops (the same density), a smaller one fewer.
    expect(dropCount('webgl', 'high', { vw: 2560, vh: 1440 })).toBeGreaterThan(dropCount('webgl', 'high', { vw: VW, vh: VH }));
    expect(dropCount('webgl', 'high', { vw: 1280, vh: 720 })).toBeLessThan(dropCount('webgl', 'high', { vw: VW, vh: VH }));
    expect(areaFactor(VW, VH)).toBe(1);
    // The most any setting can ask for, with either renderer, fits the arrays.
    for (const kind of ['webgl', 'canvas']) {
      expect(dropCount(kind, 'ultra', { vw: 7680, vh: 4320, intensity: 'heavy', amount: 1, spell: MAX_SPELL * 2 })).toBeLessThanOrEqual(MAX_DROPS);
      expect(glassCount(kind, 'ultra', 'heavy')).toBeLessThanOrEqual(MAX_GLASS);
    }
    expect(MAX_GLASS).toBe(PROFILES.ultra.glass);
  });
});

describe('the drops', () => {
  it('fall at three depths in their shares, whatever their number', () => {
    for (const n of [120, 500, 2000]) {
      const count = [0, 0, 0];
      for (let i = 0; i < n; i += 1) count[depthOf(i)] += 1;
      DEPTHS.forEach((d, k) => expect(count[k] / n).toBeCloseTo(d.share, 1));
    }
  });

  const rainfall = (n = 600, slope = 0, seconds = 3) => {
    const rain = createRainfall(2000);
    rain.resize(VW, VH);
    for (let t = 0; t < seconds; t += DT) rain.step(DT, n, slope);
    return rain;
  };

  it('keeps as many falling as it’s asked for, starting each above the screen', () => {
    const rain = createRainfall(2000);
    rain.resize(VW, VH);
    rain.step(DT, 400, 0);
    // The first drops start above the top, staggered, so the rain begins at the top.
    for (let i = 0; i < 400; i += 1) expect(rain.y[i]).toBeLessThan(VH * 0.05);
    for (let t = 0; t < 3; t += DT) rain.step(DT, 400, 0);
    expect(rain.falling).toBe(400);
    // Some are well down the screen by now: it fills in from the top.
    let low = 0;
    for (let i = 0; i < 400; i += 1) if (rain.y[i] > VH / 2) low += 1;
    expect(low).toBeGreaterThan(60);
  });

  it('thins without drops vanishing mid-air: those past the count finish their fall', () => {
    const rain = rainfall(600);
    const before = rain.falling;
    rain.step(DT, 200, 0);
    expect(rain.falling).toBeGreaterThan(200); // still falling, not cut
    expect(rain.falling).toBeLessThanOrEqual(before);
    for (let t = 0; t < 3; t += DT) rain.step(DT, 200, 0);
    expect(rain.falling).toBe(200);
    expect(rain.high).toBeLessThanOrEqual(600);
  });

  it('draws the near drops longer and faster than the far ones (motion blur)', () => {
    const rain = rainfall(900);
    const mean = [0, 0, 0];
    const n = [0, 0, 0];
    for (let i = 0; i < rain.high; i += 1) {
      if (!rain.live[i]) continue;
      mean[rain.depth[i]] += rain.len[i];
      n[rain.depth[i]] += 1;
    }
    const avg = mean.map((m, k) => m / n[k]);
    expect(avg[2]).toBeGreaterThan(avg[1]);
    expect(avg[1]).toBeGreaterThan(avg[0]);
    expect(avg[2]).toBeGreaterThan(25);
    expect(avg[0]).toBeLessThan(20);
  });

  it('is slanted by the wind, the far drops a little more than the near ones', () => {
    const still = rainfall(600, 0, 2);
    const windy = createRainfall(2000);
    windy.resize(VW, VH);
    windy.step(DT, 600, 0.4);
    const x0 = Float32Array.from(windy.x);
    const y0 = Float32Array.from(windy.y);
    windy.step(DT, 600, 0.4);
    let checked = 0;
    for (let i = 0; i < 600; i += 1) {
      const dy = windy.y[i] - y0[i];
      if (dy <= 0) continue; // started again
      const dx = windy.x[i] - x0[i];
      expect(dx / dy).toBeCloseTo(0.4 * DEPTHS[windy.depth[i]].slant, 4);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(500);
    expect(windy.slant(0)).toBeGreaterThan(windy.slant(2));
    expect(still.slant(1)).toBe(0);
  });

  it('starts drops where the wind will carry them into view, so a windy screen stays covered', () => {
    const rain = rainfall(800, 0.45, 4);
    let left = 0;
    let right = 0;
    for (let i = 0; i < rain.high; i += 1) {
      if (!rain.live[i] || rain.y[i] < 0 || rain.y[i] > VH) continue;
      if (rain.x[i] >= 0 && rain.x[i] < VW * 0.2) left += 1;
      if (rain.x[i] > VW * 0.8 && rain.x[i] <= VW) right += 1;
    }
    expect(left).toBeGreaterThan(30);
    expect(right).toBeGreaterThan(30);
  });

  it('never repeats a pattern: a drop starts somewhere new each time', () => {
    const rain = createRainfall(10);
    rain.resize(VW, VH);
    const starts = new Set();
    for (let t = 0; t < 30; t += DT) {
      const before = rain.y[0];
      rain.step(DT, 1, 0);
      if (rain.y[0] < before) starts.add(Math.round(rain.x[0]));
    }
    expect(starts.size).toBeGreaterThan(15);
  });

  it('fills the screen at once for a still frame, and clears', () => {
    const rain = createRainfall(2000);
    rain.resize(VW, VH);
    expect(rain.fill(500, 0)).toBe(500);
    let onScreen = 0;
    for (let i = 0; i < 500; i += 1) if (rain.y[i] > 0 && rain.y[i] - rain.len[i] < VH) onScreen += 1;
    expect(onScreen).toBeGreaterThan(450);
    let lower = 0;
    for (let i = 0; i < 500; i += 1) if (rain.y[i] > VH / 2) lower += 1;
    expect(lower).toBeGreaterThan(150); // spread over the whole height
    rain.clear();
    expect(rain.falling).toBe(0);
    expect(rain.high).toBe(0);
  });

  it('keeps its place when the screen is resized, scaled to the new one', () => {
    const rain = rainfall(300);
    const i = [...rain.live].findIndex(Boolean);
    const [x, y] = [rain.x[i], rain.y[i]];
    rain.resize(VW / 2, VH / 2);
    expect(rain.x[i]).toBeCloseTo(x / 2, 3);
    expect(rain.y[i]).toBeCloseTo(y / 2, 3);
    expect(rain.scale).toBe(rainScale(VH / 2));
    expect(rainScale(REF_HEIGHT)).toBe(1);
  });

  it('never grows: its arrays are the ones it started with', () => {
    const rain = createRainfall(100);
    rain.resize(VW, VH);
    const arrays = [rain.x, rain.y, rain.len, rain.live, rain.depth];
    for (let t = 0; t < 2; t += DT) rain.step(DT, 1000, 0.2);
    expect(rain.falling).toBe(100); // asked for more than it has: all it has
    expect([rain.x, rain.y, rain.len, rain.live, rain.depth]).toEqual(arrays);
    arrays.forEach((a, k) => expect([rain.x, rain.y, rain.len, rain.live, rain.depth][k]).toBe(a));
  });
});

describe('the weather', () => {
  const run = (seconds, o, seed) => {
    const w = createWeather(seed);
    const out = [];
    for (let t = 0; t < seconds; t += DT) {
      w.step(DT, o);
      out.push({ slope: w.slope, spell: w.spell, flash: w.flash });
    }
    return { w, out };
  };

  it('slants the rain no further than the wind allows, and not at all with none', () => {
    for (const wind of [0, 0.3, 1]) {
      const { out } = run(600, { wind });
      const most = Math.max(...out.map((s) => Math.abs(s.slope)));
      expect(most).toBeLessThanOrEqual(0.71 * wind + 1e-9);
      if (wind === 0) expect(most).toBe(0);
      else expect(most).toBeGreaterThan(0.25 * wind);
    }
  });

  it('shifts gently: never a jump, and a turn of the wind passes slowly through calm', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { out } = run(900, { wind: 1 }, seed);
      for (let i = 1; i < out.length; i += 1) expect(Math.abs(out[i].slope - out[i - 1].slope)).toBeLessThan(0.02);
    }
  });

  it('brings heavier spells and lulls now and then, eased', () => {
    const { out } = run(1200, { wind: 0.3 });
    const spells = out.map((s) => s.spell);
    expect(Math.max(...spells)).toBeGreaterThan(1.1);
    expect(Math.min(...spells)).toBeLessThan(0.85);
    expect(Math.max(...spells)).toBeLessThanOrEqual(1.4);
    expect(Math.min(...spells)).toBeGreaterThanOrEqual(0.6);
    for (let i = 1; i < spells.length; i += 1) expect(Math.abs(spells[i] - spells[i - 1])).toBeLessThan(0.01);
  });

  it('has no lightning unless it may come', () => {
    const { out } = run(600, { wind: 0.3, lightning: false });
    expect(out.every((s) => s.flash === 0)).toBe(true);
  });

  it('flashes faintly, at most twice in a flash, and at least half a minute apart', () => {
    for (const seed of [7, 8, 9]) {
      const { out } = run(1800, { wind: 0.3, lightning: true }, seed);
      // A flash: a stretch of frames with any light; its pulses: the peaks within it.
      const flashes = [];
      let current = null;
      out.forEach((s, i) => {
        if (s.flash > 0) {
          if (!current || i - current.end > 15) {
            current = { start: i, end: i, rises: 0 };
            flashes.push(current);
          }
          const before = out[i - 1]?.flash ?? 0;
          const after = out[i + 1]?.flash ?? 0;
          if (s.flash >= before && s.flash > after) current.rises += 1;
          current.end = i;
        }
        expect(s.flash).toBeLessThanOrEqual(1);
      });
      expect(flashes.length).toBeGreaterThanOrEqual(1800 / FLASH_GAP.max - 1);
      expect(flashes.length).toBeLessThanOrEqual(1800 / FLASH_GAP.min + 1);
      for (let k = 1; k < flashes.length; k += 1) expect((flashes[k].start - flashes[k - 1].start) * DT).toBeGreaterThanOrEqual(FLASH_GAP.min - 1);
      for (const f of flashes) {
        expect((f.end - f.start) * DT).toBeLessThan(0.7); // over in well under a second
        expect(f.rises).toBeLessThanOrEqual(2);
      }
    }
  });

  it('forgets a coming flash when lightning is switched off', () => {
    const w = createWeather(3);
    w.step(DT, { lightning: true });
    expect(w.nextFlashIn).toBeGreaterThanOrEqual(FLASH_GAP.min - 1);
    w.step(DT, { lightning: false });
    expect(w.nextFlashIn).toBe(Infinity);
    expect(w.flash).toBe(0);
  });
});

describe('the drops on the glass', () => {
  const glassFor = (n, seconds, o = {}) => {
    const g = createGlass(14);
    g.resize(VW, VH, 1);
    const seen = [];
    for (let t = 0; t < seconds; t += 0.1) {
      g.step(0.1, { count: n, wet: 0.8, ...o });
      for (let i = 0; i < g.capacity; i += 1) if (g.st[i] !== GLASS_STATES.EMPTY) seen.push({ x: g.x[i], y: g.y[i], r: g.r[i], st: g.st[i] });
    }
    return { g, seen };
  };

  it('gather only near the edges, never in the middle of the screen', () => {
    const { seen } = glassFor(14, 120);
    expect(seen.length).toBeGreaterThan(100);
    for (const d of seen) {
      const side = d.x < VW * 0.075 + 12 || d.x > VW * 0.925 - 12;
      const topCorner = d.y < VH * 0.14 && (d.x < VW * 0.25 || d.x > VW * 0.75);
      const running = d.st === GLASS_STATES.RUNNING || d.st === GLASS_STATES.DRYING;
      expect(side || topCorner || running).toBe(true);
      expect(d.y).toBeLessThan(VH * 0.98);
    }
  });

  it('are never more than they may be', () => {
    const { g } = glassFor(4, 60);
    for (let i = 4; i < g.capacity; i += 1) expect(g.st[i]).toBe(GLASS_STATES.EMPTY);
    expect(g.showing).toBeLessThanOrEqual(4);
  });

  it('now and then run down, leaving a trail of tiny drops that dry', () => {
    const { g, seen } = glassFor(14, 240);
    expect(seen.some((d) => d.st === GLASS_STATES.RUNNING)).toBe(true);
    const trails = [...g.trail.life].filter((l) => l > 0).length;
    expect(trails).toBeGreaterThan(0);
    // Dried, given time and no rain.
    for (let t = 0; t < 40; t += 0.1) g.step(0.1, { count: 0, wet: 0.8 });
    expect(g.showing).toBe(0);
    expect([...g.trail.life].every((l) => l === 0)).toBe(true);
  });

  it('come and go gently: forming and drying, never popping', () => {
    const g = createGlass(14);
    g.resize(VW, VH, 1);
    const last = new Float32Array(14);
    for (let t = 0; t < 60; t += 0.05) {
      g.step(0.05, { count: 14, wet: 0.8 });
      for (let i = 0; i < 14; i += 1) {
        if (g.st[i] !== GLASS_STATES.EMPTY) expect(Math.abs(g.a[i] - last[i])).toBeLessThan(0.08);
        last[i] = g.st[i] === GLASS_STATES.EMPTY ? 0 : g.a[i];
      }
    }
  });

  it('clears', () => {
    const { g } = glassFor(14, 30);
    g.clear();
    expect(g.showing).toBe(0);
  });
});
