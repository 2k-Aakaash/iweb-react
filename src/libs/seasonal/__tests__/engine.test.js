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
const count = (log, w, n) => log.filter((e) => e.what === w && e.name === n).length;

describe('the Seasonal Engine', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('knows what’s on before it starts, without loading or running anything', () => {
    const { engine, log, doc, p } = setup();
    engine.evaluate();
    expect(engine.getState()).toMatchObject({ started: false, mode: 'auto', base: { id: 'winter' }, occasion: { id: 'christmas', level: 1 }, effects: SNOW_EFFECTS });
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
    expect(engine.getState().next).toEqual({ id: 'winter', name: 'Winter', start: '2026-12-01' });
    expect(engine.getState().season).toEqual({ id: 'summer', name: 'Summer', kind: 'summer', kindName: 'Summer', until: '2026-08-31', next: { id: 'autumn', name: 'Autumn', kind: 'autumn', start: '2026-09-01' } });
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

  it('Winter arrives by itself at midnight on 1 December: the snow, gently', async () => {
    const { engine, log } = setup({ at: new Date(2026, 10, 30, 23, 59, 30) });
    engine.start();
    await vi.advanceTimersByTimeAsync(20000);
    expect(log).toEqual([]);
    expect(engine.getState()).toMatchObject({ shown: [], season: { id: 'autumn', next: { id: 'winter', start: '2026-12-01' } } });
    await vi.advanceTimersByTimeAsync(20000);
    expect(engine.getState()).toMatchObject({ today: '2026-12-01', shown: ['winter'], base: { id: 'winter', source: 'calendar', level: 0.3, start: '2026-12-01', end: '2027-02-28' } });
    expect(engine.getState().season).toMatchObject({ id: 'winter', until: '2027-02-28', next: { id: 'spring', start: '2027-03-01' } });
    expect(what(log)).toEqual(['create snow', 'activate snow']);
    const [snow, arrive] = log;
    expect(snow.config.density).toBeCloseTo(0.55 + 0.45 * 0.3);
    expect(snow.config.look).toBeNull(); // no Santa hat before Christmas
    expect(arrive.duration).toBe(6000); // Winter's own, slow arrival
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({ 'effect:snow': 'active' }); // Winter has no decorations: one unit
    engine.stop();
  });

  it('Christmas arrives at midnight on 15 December, over the snow already falling: the snow is never restarted', async () => {
    const { engine, log } = setup({ at: new Date(2026, 11, 14, 23, 59, 30) });
    engine.start();
    await vi.advanceTimersByTimeAsync(20000);
    expect(what(log)).toEqual(['create snow', 'activate snow']);
    await vi.advanceTimersByTimeAsync(20000);
    expect(engine.getState().occasion).toMatchObject({ id: 'christmas', level: 0.4 });
    expect(engine.getState().shown).toEqual(['winter', 'christmas']);
    expect(what(log, 'christmas')).toEqual(['create christmas', 'activate christmas']);
    expect(count(log, 'create', 'snow')).toBe(1);
    expect(log.filter((e) => e.what === 'update' && e.name === 'snow').at(-1).config.look.hat).toBe('santa');
    expect(engine.getState().units).toMatchObject({ 'effect:snow': 'active' });
    engine.stop();
  });

  it('Christmas leaves at midnight after Boxing Day: the lights go out, and Winter’s snow carries on', async () => {
    const { engine, log } = setup({ at: new Date(2026, 11, 26, 23, 59, 0) });
    engine.start();
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState().level).toBe(0.6); // Winter's mid-season snow; Christmas is at 0.5
    await vi.advanceTimersByTimeAsync(60000); // past midnight
    await vi.advanceTimersByTimeAsync(10000);
    const out = log.filter((e) => e.what === 'deactivate' || e.what === 'dispose');
    expect(what(out)).toEqual(['deactivate christmas', 'dispose christmas']);
    expect(out[0].duration).toBe(1600);
    expect(count(log, 'create', 'snow')).toBe(1);
    expect(log.filter((e) => e.what === 'update' && e.name === 'snow').at(-1).config.look).toBeNull(); // the Santa hat comes off
    expect(engine.getState()).toMatchObject({ today: '2026-12-27', shown: ['winter'], base: { id: 'winter' }, occasion: null, units: { 'effect:snow': 'active' } });
    expect(engine.getState().soundscape).toBeNull();
    expect(vi.getTimerCount()).toBe(1); // only the calendar's
    engine.stop();
  });

  it('Winter leaves at midnight on 1 March: the snow dies away, and all is given back', async () => {
    const { engine, log } = setup({ at: new Date(2027, 1, 28, 23, 59, 0) });
    engine.start();
    await vi.advanceTimersByTimeAsync(10000);
    expect(engine.getState().level).toBeCloseTo(0.3);
    await vi.advanceTimersByTimeAsync(60000);
    await vi.advanceTimersByTimeAsync(10000);
    expect(what(log)).toEqual(['create snow', 'activate snow', 'deactivate snow', 'dispose snow']);
    expect(log[2].duration).toBe(4000); // Winter's own, slow leaving
    expect(engine.getState()).toMatchObject({ today: '2027-03-01', shown: [], units: {}, season: { id: 'spring' } });
    expect(vi.getTimerCount()).toBe(1);
    engine.stop();
  });

  it('a change of region moves the seasons at once: the snow goes in the south’s summer, Christmas stays', async () => {
    const { engine, log, p } = setup();
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:snow': 'active' });
    p.set({ ...p.get(), region: 'south' });
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState()).toMatchObject({ region: { id: 'south' }, season: { id: 'summer' }, shown: ['christmas'], effects: [], units: { 'experience:christmas': 'active' } });
    expect(what(log, 'snow').slice(-2)).toEqual(['deactivate snow', 'dispose snow']);
    p.set({ ...p.get(), region: 'north' });
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState()).toMatchObject({ shown: ['winter', 'christmas'], units: { 'experience:christmas': 'active', 'effect:snow': 'active' } });
    expect(count(log, 'create', 'christmas')).toBe(1); // the lights stayed up throughout
    expect(count(log, 'create', 'snow') - count(log, 'dispose', 'snow')).toBe(1); // one snow, never two
    engine.stop();
  });

  it('a winter that begins while the tab is hidden waits, paused, until it’s shown', async () => {
    const { engine, log, doc } = setup({ at: new Date(2026, 10, 30, 23, 59, 30) });
    engine.start();
    doc.show('hidden');
    await vi.advanceTimersByTimeAsync(40000); // past midnight, hidden
    expect(what(log)).toEqual(['create snow', 'pause snow', 'activate snow']);
    doc.show('visible');
    expect(what(log).at(-1)).toBe('resume snow');
    expect(count(log, 'create', 'snow')).toBe(1);
    engine.stop();
  });

  it('turned off, Winter switches off by itself: Christmas comes without snow', async () => {
    const { engine, log, p } = setup();
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    p.set({ ...p.get(), experiences: { ...p.get().experiences, winter: { enabled: false } } });
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState()).toMatchObject({ shown: ['christmas'], effects: [], units: { 'experience:christmas': 'active' } });
    expect(what(log, 'snow').slice(-2)).toEqual(['deactivate snow', 'dispose snow']);
    engine.stop();
  });

  it('a snow that fails to load leaves the homepage, and Christmas’s lights, as they are', async () => {
    vi.setSystemTime(new Date(2026, 11, 24, 10, 0, 0));
    const log = [];
    const registry = createExperienceRegistry();
    registerExperiences(registry, { christmas: () => fakeModule('christmas', log) });
    const effects = createEffectRegistry();
    effects.register({ id: 'snow', provides: SNOW_EFFECTS, interactions: SNOW_INTERACTIONS, load: () => fakeModule('snow', log, { fail: true }), configure: snowConfig });
    const p = store(normalizeSeasonal({}));
    const warn = vi.fn();
    const engine = createSeasonalEngine({ registry, effects, prefs: { get: () => p.get(), subscribe: p.subscribe, set: () => {}, setOn: () => {} }, doc: fakeDocument(), warn });
    engine.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active', 'effect:snow': 'failed' });
    expect(engine.unitError('effect:snow')).toMatch(/failed to load/);
    expect(warn).toHaveBeenCalled();
    engine.stop();
    expect(engine.getState().units).toEqual({});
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

  it('Manual: the user’s choice stands in for the season; Christmas still comes and goes over it', async () => {
    const { engine, log, p } = setup({ at: new Date(2026, 11, 26, 23, 59, 0), prefs: { mode: 'manual', manual: 'winter-wonderland' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(7000);
    expect(engine.getState()).toMatchObject({ mode: 'manual', shown: ['winter-wonderland', 'christmas'], base: { source: 'manual' }, occasion: { source: 'calendar' } });
    await vi.advanceTimersByTimeAsync(3 * 3600 * 1000); // past midnight, and on
    expect(engine.getState()).toMatchObject({ today: '2026-12-27', mode: 'manual', shown: ['winter-wonderland'], overlapping: [] });
    expect(p.get().mode).toBe('manual');
    expect(count(log, 'create', 'snow')).toBe(1);
    expect(what(log, 'christmas').slice(-2)).toEqual(['deactivate christmas', 'dispose christmas']);
    engine.stop();
  });

  it('Manual in July: the season the user chose, then back to Automatic as it was', async () => {
    const { engine, log, p } = setup({ at: new Date(2026, 6, 1, 9, 0, 0), prefs: { mode: 'manual', manual: 'winter' } });
    engine.start();
    await vi.advanceTimersByTimeAsync(7000);
    expect(engine.getState()).toMatchObject({ mode: 'manual', choice: 'manual', manual: 'winter', shown: ['winter'], base: { source: 'manual', level: 1 }, season: { id: 'summer' } });
    expect(log.find((e) => e.what === 'create').config.density).toBe(1);
    p.set({ ...p.get(), mode: 'auto' });
    await vi.advanceTimersByTimeAsync(7000);
    expect(engine.getState()).toMatchObject({ mode: 'auto', shown: [], units: {} });
    expect(p.get().manual).toBe('winter'); // kept for next time
    engine.stop();
  });

  it('previews Christmas in July, for the session, without touching the clock or the settings', async () => {
    const { engine, log, p } = setup({ at: new Date(2026, 6, 1, 9, 0, 0), prefs: { mode: 'off' } });
    engine.start();
    expect(engine.preview('christmas')).toBe(true);
    expect(engine.preview('easter')).toBe(false);
    await vi.advanceTimersByTimeAsync(6000);
    // Christmas as it is here at Christmas: over Winter's snow, in the north.
    expect(engine.getState()).toMatchObject({ mode: 'preview', preview: 'christmas', today: '2026-07-01', base: { id: 'winter', source: 'preview' }, occasion: { id: 'christmas', source: 'preview', level: 1 } });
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

  it('dismiss: this Christmas and this winter only (next year’s come by themselves); Manual goes back to Automatic', async () => {
    const { engine, p } = setup({ prefs: { mode: 'manual', manual: 'christmas' } });
    engine.start();
    engine.dismiss();
    expect(p.get()).toMatchObject({ mode: 'auto', snoozed: { christmas: '2026-12-15', winter: '2026-12-01' } });
    expect(engine.getState().shown).toEqual([]);
    engine.stop();
    // After Christmas, the winter stays off; next December, both come back.
    const january = setup({ at: new Date(2027, 0, 10, 9, 0, 0), prefs: p.get() });
    january.engine.evaluate();
    expect(january.engine.getState().shown).toEqual([]);
    const next = setup({ at: new Date(2027, 11, 15, 9, 0, 0), prefs: p.get() });
    next.engine.evaluate();
    expect(next.engine.getState().shown).toEqual(['winter', 'christmas']);
  });

  it('dismiss switches off what the user switched on; restore brings back today’s, or Winter Wonderland', async () => {
    const { engine, p } = setup({ prefs: ww(true) });
    engine.start();
    expect(engine.wouldRestore('winter-wonderland')).toEqual(['christmas', 'winter']);
    engine.dismiss();
    expect(p.get().experiences['winter-wonderland'].on).toBe(false);
    expect(engine.getState().shown).toEqual([]);
    engine.restore('winter-wonderland');
    expect(p.get().snoozed).toEqual({});
    expect(engine.getState().shown).toEqual(['winter', 'christmas']); // the calendar's are on today: no need for more
    expect(p.get().experiences['winter-wonderland'].on).toBe(false);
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
    expect(told.engine.getState()).toMatchObject({ base: null, effects: [], shown: ['christmas'] }); // and no snow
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
