import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSeasonalEngine } from '../engine.js';
import { createEffectRegistry, createExperienceRegistry } from '../registry.js';
import { registerExperiences } from '../experiences/index.js';
import { normalizeSeasonal } from '../prefs.js';
import { SNOW_EFFECTS, SNOW_INTERACTIONS, snowConfig } from '../../winter/effectConfig.js';

// ── Fakes: a store, a page, and modules that record what's done to them ──
function store(initial) {
  let value = initial;
  const listeners = new Set();
  return {
    get: () => value,
    set(next) {
      value = next;
      for (const fn of [...listeners]) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    get listening() {
      return listeners.size;
    },
  };
}

function fakeDocument() {
  const listeners = new Set();
  return {
    visibilityState: 'visible',
    addEventListener: (type, fn) => type === 'visibilitychange' && listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
    show(state) {
      this.visibilityState = state;
      for (const fn of [...listeners]) fn();
    },
    get listening() {
      return listeners.size;
    },
  };
}

function fakeModule(name, log, { fail = false } = {}) {
  if (fail) return Promise.reject(new Error(`${name} failed to load`));
  return Promise.resolve({
    default: {
      create({ config }) {
        log.push({ what: 'create', name, config, at: Date.now() });
        return {
          activate: ({ duration }) => {
            log.push({ what: 'activate', name, duration, at: Date.now() });
            return new Promise((resolve) => setTimeout(resolve, duration));
          },
          update: (c) => log.push({ what: 'update', name, config: c, at: Date.now() }),
          pause: () => log.push({ what: 'pause', name, at: Date.now() }),
          resume: () => log.push({ what: 'resume', name, at: Date.now() }),
          deactivate: ({ duration }) => {
            log.push({ what: 'deactivate', name, duration, at: Date.now() });
            return new Promise((resolve) => setTimeout(resolve, duration));
          },
          dispose: () => log.push({ what: 'dispose', name, at: Date.now() }),
        };
      },
    },
  });
}

function setup({ at = new Date(2026, 11, 24, 10, 0, 0), prefs = {}, signals = () => ({}), christmasFails = false } = {}) {
  vi.setSystemTime(at);
  const log = [];
  const registry = createExperienceRegistry();
  registerExperiences(registry, { christmas: () => fakeModule('christmas', log, { fail: christmasFails }) });
  const effects = createEffectRegistry();
  const snowSettings = store({ intensity: 'moderate', wind: 40 });
  effects.register({
    id: 'snow',
    provides: SNOW_EFFECTS,
    interactions: SNOW_INTERACTIONS,
    settings: snowSettings,
    load: () => fakeModule('snow', log),
    configure: snowConfig,
  });
  const p = store(normalizeSeasonal(prefs));
  const api = {
    get: () => p.get(),
    subscribe: (fn) => p.subscribe(fn),
    set: (patch) => p.set(normalizeSeasonal({ ...p.get(), ...patch })),
    setOn: (id, on) => p.set(normalizeSeasonal({ ...p.get(), experiences: { ...p.get().experiences, [id]: { ...p.get().experiences[id], on } } })),
  };
  const doc = fakeDocument();
  const warn = vi.fn();
  const engine = createSeasonalEngine({ registry, effects, prefs: api, signals, doc, warn });
  return { engine, log, p, doc, snowSettings, warn };
}

const what = (log, name) => log.filter((e) => !name || e.name === name).map((e) => `${e.what} ${e.name}`);
const ww = (on) => ({ experiences: { 'winter-wonderland': { on } } });

describe('the Seasonal Engine', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('knows what’s on before it starts, without loading or running anything', () => {
    const { engine, log, doc, p } = setup();
    engine.evaluate();
    expect(engine.getState()).toMatchObject({ started: false, mode: 'auto', occasion: { id: 'christmas', level: 1 }, effects: SNOW_EFFECTS });
    expect(log).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
    expect(doc.listening).toBe(0);
    expect(p.listening).toBe(0);
  });

  it('on an ordinary day, starting runs nothing but one daily timer', async () => {
    const { engine, log, doc } = setup({ at: new Date(2026, 6, 1, 9, 0, 0) });
    engine.start();
    await vi.advanceTimersByTimeAsync(10000);
    expect(log).toEqual([]);
    expect(engine.getState()).toMatchObject({ started: true, shown: [], effects: [], units: {} });
    expect(engine.getState().next).toEqual({ id: 'christmas', name: 'Christmas', start: '2026-12-15' });
    expect(vi.getTimerCount()).toBe(1); // the calendar's
    expect(doc.listening).toBe(2); // the calendar's, and pausing what runs while hidden
    engine.stop();
  });

  it('on Christmas Eve: the lights first, then the snow, gently building up', async () => {
    const { engine, log } = setup();
    engine.start();
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'loading', 'effect:snow': 'waiting' });
    await vi.advanceTimersByTimeAsync(700);
    expect(what(log)).toEqual(['create christmas', 'activate christmas', 'create snow', 'activate snow']);
    const [christmas, , snow] = log;
    expect(christmas.config).toMatchObject({ experience: 'christmas', level: 1, today: '2026-12-24', occurrence: '2026-12-15', animations: true });
    expect(christmas.config.settings).toEqual({ lights: 'colour' }); // its option's default
    expect(log[1].duration).toBe(1200);
    expect(snow.at - christmas.at).toBe(700);
    expect(log[3].duration).toBe(4500);
    expect(snow.config).toMatchObject({
      settings: { intensity: 'moderate', wind: 40, quality: 'auto' },
      accumulate: true,
      allow: { parting: true, wind: true, brushing: true, rolling: true, snowman: true, throwing: true },
      density: 1,
      look: { hat: 'santa' },
      animations: true,
    });
    await vi.advanceTimersByTimeAsync(4500);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:snow': 'active' });
    engine.stop();
  });

  it('builds up day by day: the running units are updated at midnight, never restarted', async () => {
    const { engine, log } = setup({ at: new Date(2026, 11, 20, 23, 59, 0) });
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    const before = log.find((e) => e.what === 'create' && e.name === 'snow').config.density;
    await vi.advanceTimersByTimeAsync(60000);
    const updates = log.filter((e) => e.what === 'update');
    expect(updates.map((e) => e.name).sort()).toEqual(['christmas', 'snow']);
    expect(updates.find((e) => e.name === 'snow').config.density).toBeGreaterThan(before);
    expect(updates.find((e) => e.name === 'christmas').config.today).toBe('2026-12-21');
    expect(log.filter((e) => e.what === 'create')).toHaveLength(2);
    engine.stop();
  });

  it('arrives by itself at midnight on 15 December', async () => {
    const { engine, log } = setup({ at: new Date(2026, 11, 14, 23, 59, 30) });
    engine.start();
    await vi.advanceTimersByTimeAsync(20000);
    expect(log).toEqual([]);
    await vi.advanceTimersByTimeAsync(20000);
    expect(engine.getState().occasion).toMatchObject({ id: 'christmas', level: 0.4 });
    expect(what(log).slice(0, 2)).toEqual(['create christmas', 'activate christmas']);
    engine.stop();
  });

  it('leaves at midnight after Boxing Day: the snow dies away first, then the lights go out, and all is given back', async () => {
    const { engine, log } = setup({ at: new Date(2026, 11, 26, 23, 59, 0) });
    engine.start();
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState().level).toBe(0.5);
    await vi.advanceTimersByTimeAsync(60000); // past midnight
    await vi.advanceTimersByTimeAsync(10000);
    const out = log.filter((e) => e.what === 'deactivate' || e.what === 'dispose');
    expect(what(out)).toEqual(['deactivate snow', 'deactivate christmas', 'dispose snow', 'dispose christmas']);
    const [snowOut, lightsOut] = out;
    expect(lightsOut.at - snowOut.at).toBe(2200); // Christmas's decorationsDelay
    expect(snowOut.duration).toBe(2600);
    expect(lightsOut.duration).toBe(1600);
    expect(engine.getState()).toMatchObject({ today: '2026-12-27', shown: [], units: {} });
    expect(vi.getTimerCount()).toBe(1); // only the calendar's
    engine.stop();
  });

  it('Christmas on top of Winter Wonderland: one snow, the holiday’s look', async () => {
    const { engine, log } = setup({ at: new Date(2026, 11, 15, 12, 0, 0), prefs: ww(true) });
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState()).toMatchObject({ base: { id: 'winter-wonderland' }, occasion: { id: 'christmas', level: 0.4 } });
    expect(log.filter((e) => e.what === 'create').map((e) => e.name)).toEqual(['christmas', 'snow']);
    const snow = log.find((e) => e.name === 'snow' && e.what === 'create');
    expect(snow.config.density).toBe(1); // the snow the user asked for, all of it
    expect(snow.config.look.hat).toBe('santa');
    expect(log.find((e) => e.name === 'christmas').config.level).toBeCloseTo(0.4); // the lights: some lit
    engine.stop();
  });

  it('Manual: what the user chose, and the calendar never overrides it', async () => {
    const { engine, log, p } = setup({ at: new Date(2026, 11, 25, 23, 59, 0), prefs: { mode: 'manual', manual: 'winter-wonderland' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(engine.getState()).toMatchObject({ mode: 'manual', shown: ['winter-wonderland'] });
    expect(what(log)).toEqual(['create snow', 'activate snow']);
    await vi.advanceTimersByTimeAsync(3 * 3600 * 1000); // past midnight, and on
    expect(engine.getState()).toMatchObject({ today: '2026-12-26', mode: 'manual', shown: ['winter-wonderland'] });
    expect(p.get().mode).toBe('manual');
    expect(log.some((e) => e.name === 'christmas')).toBe(false);
    engine.stop();
  });

  it('previews Christmas in July, for the session, without touching the clock or the settings', async () => {
    const { engine, log, p } = setup({ at: new Date(2026, 6, 1, 9, 0, 0), prefs: { mode: 'off' } });
    engine.start();
    expect(engine.preview('christmas')).toBe(true);
    expect(engine.preview('easter')).toBe(false);
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState()).toMatchObject({ mode: 'preview', preview: 'christmas', today: '2026-07-01', occasion: { id: 'christmas', source: 'preview', level: 1 } });
    expect(what(log)).toEqual(['create christmas', 'activate christmas', 'create snow', 'activate snow']);
    expect(new Date().getMonth()).toBe(6);
    expect(p.get().mode).toBe('off');
    engine.endPreview();
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState()).toMatchObject({ mode: 'off', choice: 'off', preview: null, shown: [], units: {} });
    engine.stop();
  });

  it('turned off mid-Christmas, everything leaves and is given back; on again, it returns', async () => {
    const { engine, log, p } = setup();
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    p.set({ ...p.get(), mode: 'off' });
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({});
    expect(what(log).filter((x) => x.startsWith('dispose'))).toEqual(['dispose snow', 'dispose christmas']);
    p.set({ ...p.get(), mode: 'auto' });
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:snow': 'active' });
    engine.stop();
  });

  it('switching on and off quickly, many times, leaves exactly one of each, or none', async () => {
    const { engine, log, p } = setup();
    engine.start();
    for (let i = 0; i < 25; i += 1) {
      p.set({ ...p.get(), mode: i % 2 ? 'auto' : 'off' });
      await vi.advanceTimersByTimeAsync(37 * (i % 7));
    }
    p.set({ ...p.get(), mode: 'auto' });
    await vi.advanceTimersByTimeAsync(10000);
    const count = (w, n) => log.filter((e) => e.what === w && e.name === n).length;
    for (const n of ['christmas', 'snow']) expect(count('create', n) - count('dispose', n)).toBe(1);
    p.set({ ...p.get(), mode: 'off' });
    await vi.advanceTimersByTimeAsync(10000);
    for (const n of ['christmas', 'snow']) expect(count('create', n)).toBe(count('dispose', n));
    expect(vi.getTimerCount()).toBe(1);
    engine.stop();
  });

  it('dismiss: this year’s Christmas only (next year’s comes by itself); Manual goes back to Automatic', async () => {
    const { engine, p } = setup({ prefs: { mode: 'manual', manual: 'christmas' } });
    engine.start();
    engine.dismiss();
    expect(p.get()).toMatchObject({ mode: 'auto', snoozed: { christmas: '2026-12-15' } });
    expect(engine.getState().shown).toEqual([]);
    engine.stop();
    // Next December, with the same settings.
    const next = setup({ at: new Date(2027, 11, 15, 9, 0, 0), prefs: p.get() });
    next.engine.evaluate();
    expect(next.engine.getState().occasion.id).toBe('christmas');
  });

  it('dismiss switches off what the user switched on; restore brings back today’s, or Winter Wonderland', async () => {
    const { engine, p } = setup({ prefs: ww(true) });
    engine.start();
    engine.dismiss();
    expect(p.get().experiences['winter-wonderland'].on).toBe(false);
    expect(engine.getState().shown).toEqual([]);
    engine.restore('winter-wonderland');
    expect(p.get().snoozed).toEqual({});
    expect(engine.getState().shown).toEqual(['christmas']); // Christmas is on today: no need for more
    engine.stop();

    const july = setup({ at: new Date(2026, 6, 1, 9, 0, 0), prefs: { mode: 'off' } });
    july.engine.start();
    july.engine.restore('winter-wonderland');
    expect(july.p.get()).toMatchObject({ mode: 'auto', experiences: { 'winter-wonderland': { on: true } } });
    expect(july.engine.getState().shown).toEqual(['winter-wonderland']);
    july.engine.stop();
  });

  it('dismissing a preview only ends the preview', () => {
    const { engine, p } = setup({ at: new Date(2026, 6, 1, 9, 0, 0), prefs: ww(true) });
    engine.start();
    engine.preview('christmas');
    engine.dismiss();
    expect(engine.getState().preview).toBeNull();
    expect(p.get().experiences['winter-wonderland'].on).toBe(true);
    engine.stop();
  });

  it('the snow follows its own settings and the user’s choices while it runs', async () => {
    const { engine, log, p, snowSettings } = setup();
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    snowSettings.set({ intensity: 'heavy', wind: 40 });
    p.set({ ...p.get(), interactions: false, animations: false, quality: 'low' });
    const update = log.filter((e) => e.what === 'update' && e.name === 'snow').at(-1);
    expect(update.config).toMatchObject({
      settings: { intensity: 'heavy', quality: 'low' },
      allow: { parting: false, wind: false, brushing: false, rolling: false, snowman: false, throwing: false },
      animations: false,
    });
    expect(log.filter((e) => e.what === 'create')).toHaveLength(2);
    engine.stop();
  });

  it('a hidden tab pauses everything it runs; shown again, it resumes and looks at the date', async () => {
    const { engine, log, doc } = setup();
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    doc.show('hidden');
    expect(what(log).slice(-2).sort()).toEqual(['pause christmas', 'pause snow']);
    doc.show('visible');
    expect(what(log).slice(-2).sort()).toEqual(['resume christmas', 'resume snow']);
    engine.stop();
  });

  it('transition types: a crossfade overlaps the two, a fade goes out and then in, none is instant', async () => {
    // Two experiences of the user's (test fixtures), Manual switching from one to the other.
    const run = async (type) => {
      vi.setSystemTime(new Date(2026, 6, 1, 12, 0, 0));
      const log = [];
      const registry = createExperienceRegistry();
      const fixture = (id) => ({ id, name: id, category: 'ambient', schedule: { type: 'manual' }, transitions: { enter: { type, duration: 1000 }, exit: { type, duration: 1000 } } });
      registry.register(fixture('aurora'), { load: () => fakeModule('aurora', log) });
      registry.register(fixture('meadow'), { load: () => fakeModule('meadow', log) });
      const p = store(normalizeSeasonal({ mode: 'manual', manual: 'aurora' }));
      const api = { get: () => p.get(), subscribe: (fn) => p.subscribe(fn), set: (patch) => p.set(normalizeSeasonal({ ...p.get(), ...patch })), setOn: () => {} };
      const engine = createSeasonalEngine({ registry, effects: createEffectRegistry(), prefs: api, doc: fakeDocument(), warn: vi.fn() });
      engine.start();
      await vi.advanceTimersByTimeAsync(3000);
      log.length = 0;
      const t0 = Date.now();
      api.set({ manual: 'meadow' });
      await vi.advanceTimersByTimeAsync(5000);
      const find = (w, name) => log.find((e) => e.what === w && e.name === name);
      const out = {
        leaves: find('deactivate', 'aurora').at - t0,
        gone: find('dispose', 'aurora').at - t0,
        arrives: find('create', 'meadow').at - t0,
        exitDuration: find('deactivate', 'aurora').duration,
        enterDuration: find('activate', 'meadow').duration,
        state: engine.getState().units,
      };
      engine.stop();
      return out;
    };
    const crossfade = await run('crossfade');
    expect(crossfade).toMatchObject({ leaves: 0, arrives: 0, gone: 1000, exitDuration: 1000, enterDuration: 1000, state: { 'experience:meadow': 'active' } });
    const fade = await run('fade');
    expect(fade).toMatchObject({ leaves: 0, gone: 1000, exitDuration: 1000, enterDuration: 1000, state: { 'experience:meadow': 'active' } });
    expect(fade.arrives).toBeGreaterThanOrEqual(fade.gone); // only once the other has gone
    const none = await run('none');
    expect(none).toMatchObject({ leaves: 0, arrives: 0, gone: 0, exitDuration: 0, enterDuration: 0, state: { 'experience:meadow': 'active' } });
  });

  it('a module that fails to load leaves the rest running', async () => {
    const { engine, warn } = setup({ christmasFails: true });
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'failed', 'effect:snow': 'active' });
    expect(engine.unitError('experience:christmas')).toMatch(/failed to load/);
    expect(warn).toHaveBeenCalled();
    engine.stop();
  });

  it('stop gives everything back: no unit, no timer, no listener', async () => {
    const { engine, log, doc, p, snowSettings } = setup();
    engine.start();
    engine.start(); // once only
    await vi.advanceTimersByTimeAsync(6000);
    engine.stop();
    expect(what(log).filter((x) => x.startsWith('dispose')).sort()).toEqual(['dispose christmas', 'dispose snow']);
    expect(vi.getTimerCount()).toBe(0);
    expect(doc.listening).toBe(0);
    expect(p.listening).toBe(0);
    expect(snowSettings.listening).toBe(0);
    expect(engine.getState().started).toBe(false);
  });

  it('tells listeners only when something changed', () => {
    const { engine } = setup();
    const fn = vi.fn();
    engine.subscribe(fn);
    engine.evaluate();
    engine.evaluate();
    engine.evaluate();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('the region: chosen, or from what the user told iWeb, or the Northern Hemisphere', () => {
    const chosen = setup({ prefs: { region: 'india' } });
    chosen.engine.evaluate();
    expect(chosen.engine.getState().region).toEqual({ id: 'india', name: 'India and South Asia', auto: false, from: null, detected: { id: 'north', name: 'Northern Hemisphere', from: null } });
    // A region chosen by hand still shows what Automatic would find.
    const both = setup({ prefs: { region: 'india' }, signals: () => ({ country: 'AU', from: { kind: 'holidays', label: 'AU' } }) });
    both.engine.evaluate();
    expect(both.engine.getState().region).toMatchObject({ id: 'india', auto: false, detected: { id: 'south', name: 'Southern Hemisphere', from: { kind: 'holidays', label: 'AU' } } });
    const told = setup({ signals: () => ({ country: 'AU', from: { kind: 'holidays', label: 'AU' } }) });
    told.engine.evaluate();
    expect(told.engine.getState().region).toMatchObject({ id: 'south', auto: true, from: { kind: 'holidays' } });
    expect(told.engine.getState().season).toMatchObject({ id: 'summer' });
    expect(told.engine.getState().occasion.id).toBe('christmas'); // the same Christmas, in summer
    const unknown = setup({
      signals: () => {
        throw new Error('storage blocked');
      },
    });
    unknown.engine.evaluate();
    expect(unknown.engine.getState().region).toMatchObject({ id: 'north', auto: true, from: null });
    expect(unknown.warn).toHaveBeenCalled();
  });
});
