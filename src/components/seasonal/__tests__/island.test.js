import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSeasonalEngine } from '../../../libs/seasonal/engine.js';
import { createEffectRegistry, createExperienceRegistry } from '../../../libs/seasonal/registry.js';
import { registerExperiences } from '../../../libs/seasonal/experiences/index.js';
import { normalizeSeasonal } from '../../../libs/seasonal/prefs.js';
import { ICONS } from '../../../libs/seasonal/schema.js';
import { SNOW_EFFECTS, SNOW_INTERACTIONS, snowConfig } from '../../../libs/winter/effectConfig.js';
import { islandInfo } from '../../../libs/seasonal/index.js';
import { islandModel, listNames, occasionText } from '../island.js';
import { SEASONAL_ICONS } from '../icons.js';
import { rainStatus } from '../../rain/rainHome.jsx';
import { RAIN_DEFAULTS, RAIN_INTENSITIES } from '../../../libs/rain/prefs.js';

// The Dynamic Island's content is worked out the same way for any experience: these use one
// with no snow (and no effects at all) beside iWeb's Christmas.

const MONSOON = {
  id: 'test-monsoon',
  name: 'Monsoon',
  category: 'season',
  schedule: { type: 'annual', start: { month: 6, day: 1 }, end: { month: 9, day: 30 } },
  days: [{ at: '06-01', name: 'First rains', greeting: 'The rains are here' }],
  island: { title: 'Monsoon' },
};

const module = () => Promise.resolve({ default: { create: () => ({ dispose() {} }) } });

function engineAt(date, prefs = {}) {
  vi.setSystemTime(date);
  const registry = createExperienceRegistry();
  registerExperiences(registry, { christmas: module });
  registry.register(MONSOON, { load: null });
  const effects = createEffectRegistry();
  effects.register({ id: 'snow', provides: SNOW_EFFECTS, interactions: SNOW_INTERACTIONS, load: module, configure: snowConfig });
  let p = normalizeSeasonal(prefs);
  const api = { get: () => p, subscribe: () => () => {}, set: (patch) => (p = normalizeSeasonal({ ...p, ...patch })), setOn: () => {} };
  return createSeasonalEngine({ registry, effects, prefs: api, doc: null, warn: () => {} });
}

const snowPart = (over = {}) => ({ status: { short: 'Snowing', long: 'Snow is falling' }, urgent: false, actions: [{ id: 'pause', label: 'Pause snowfall' }], ...over });
const model = (engine, parts) => islandModel(engine.getState(), islandInfo(engine.getState()), parts);

describe('the Dynamic Island, for any experience', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows an experience with no effects by its own data alone', async () => {
    const engine = engineAt(new Date(2026, 6, 14, 9));
    engine.evaluate();
    expect(model(engine, [])).toBeNull(); // not started: nothing shows
    engine.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(engine.getState().effects).toEqual([]);
    expect(model(engine, [])).toEqual({
      id: 'test-monsoon',
      title: 'Monsoon',
      icon: null,
      text: { short: 'Monsoon', long: expect.stringMatching(/^On until 30 September$|^On until September 30$/) },
      actions: [],
      controlsLabel: 'Monsoon controls',
      offLabel: 'Turn off Monsoon',
    });
    engine.stop();
  });

  it('names the day when it has one', async () => {
    const engine = engineAt(new Date(2027, 5, 1, 9));
    engine.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(model(engine, []).text).toEqual({ short: 'First rains', long: 'First rains' });
    engine.stop();
  });

  it('waits while what’s on is still loading, then counts down', async () => {
    const engine = engineAt(new Date(2026, 11, 20, 9));
    engine.start();
    expect(Object.values(engine.getState().units)).toContain('loading');
    expect(model(engine, [])).toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    const m = model(engine, [snowPart()]);
    expect(m.text).toEqual({ short: '5 days', long: '5 days until Christmas' });
    expect(m.actions.map((a) => a.id)).toEqual(['pause']);
    expect(m.offLabel).toBe('Turn off Christmas and Winter'); // the switch turns off both, as it says
    engine.stop();
  });

  it('after Christmas, the season’s own: Winter, until its last day', async () => {
    const engine = engineAt(new Date(2026, 11, 27, 9));
    engine.start();
    await vi.advanceTimersByTimeAsync(7000);
    const m = model(engine, []);
    expect(m).toMatchObject({ id: 'winter', title: 'Winter', icon: 'snowflake', offLabel: 'Turn off Winter' });
    expect(m.text.short).toBe('Winter');
    expect(m.text.long).toMatch(/^On until .*28/);
    expect(model(engine, [snowPart()]).text.long).toBe('Snow is falling');
    engine.stop();
  });

  it('Christmas in the Southern Hemisphere’s summer: the countdown, without snow', async () => {
    const engine = engineAt(new Date(2026, 11, 20, 9), { region: 'south' });
    engine.start();
    await vi.advanceTimersByTimeAsync(5000);
    const m = model(engine, []);
    expect(m).toMatchObject({ id: 'christmas', offLabel: 'Turn off Christmas', actions: [] });
    expect(m.text.long).toBe('5 days until Christmas');
    expect(engine.getState().units).toEqual({ 'experience:christmas': 'active' });
    engine.stop();
  });

  it('puts an effect’s urgent line first, and its ordinary one only when the experience has none', async () => {
    const engine = engineAt(new Date(2026, 11, 24, 9));
    engine.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(model(engine, [snowPart()]).text).toEqual({ short: 'Christmas Eve', long: 'Christmas Eve' });
    expect(model(engine, [snowPart({ status: { short: 'Paused', long: 'Snowfall paused' }, urgent: true })]).text.long).toBe('Snowfall paused');
    engine.stop();
    const later = engineAt(new Date(2026, 11, 26, 9));
    later.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(model(later, [snowPart()]).text.long).toBe('Snow is falling'); // the 26th has no name, and nothing to count down to
    later.stop();
  });

  it('ends a preview rather than turning anything off', async () => {
    const engine = engineAt(new Date(2026, 6, 14, 9));
    engine.start();
    engine.preview('christmas');
    await vi.advanceTimersByTimeAsync(5000);
    const m = model(engine, []);
    expect(m.text).toEqual({ short: 'Christmas', long: 'Preview' });
    expect(m.offLabel).toBe('End the preview');
    engine.stop();
  });

  it('Monsoon: the rain’s line and its button, urgent while the rain is paused', async () => {
    const engine = engineAt(new Date(2026, 6, 15, 9), { region: 'india' });
    engine.start();
    await vi.advanceTimersByTimeAsync(5000);
    const part = (settings) => {
      const { urgent, ...status } = rainStatus({ ...RAIN_DEFAULTS, ...settings });
      return { status, urgent, actions: [{ id: 'pause-rain', label: settings.paused ? 'Resume rain' : 'Pause rain' }] };
    };
    const m = model(engine, [part({})]);
    expect(m).toMatchObject({ id: 'monsoon', title: 'Monsoon', icon: 'rain', offLabel: 'Turn off Monsoon', controlsLabel: 'Monsoon controls' });
    expect(m.text).toEqual({ short: 'Raining', long: 'Rain is falling' });
    expect(m.actions.map((a) => a.id)).toEqual(['pause-rain']);
    expect(model(engine, [part({ intensity: 'drizzle' })]).text.long).toBe('A drizzle is falling');
    expect(model(engine, [part({ paused: true })]).text).toEqual({ short: 'Paused', long: 'Rain paused' });
    expect(model(engine, []).text.long).toMatch(/^On until .*30/); // before the rain says anything
    engine.stop();
  });

  it('shows nothing for an experience that says nothing for the island', async () => {
    const engine = engineAt(new Date(2026, 6, 14, 9));
    engine.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(islandModel(engine.getState(), null, [snowPart()])).toBeNull();
    engine.stop();
  });
});

describe('the island’s words', () => {
  it('counts the days, and says tomorrow', () => {
    expect(occasionText({ title: 'New Year', daysLeft: 1 })).toEqual({ short: '1 day', long: 'New Year is tomorrow' });
    expect(occasionText({ title: 'New Year', daysLeft: 12 })).toEqual({ short: '12 days', long: '12 days until New Year' });
    expect(occasionText({ title: 'New Year' })).toBeNull();
    expect(occasionText(null)).toBeNull();
  });

  it('lists names as a sentence does', () => {
    expect(listNames([])).toBe('');
    expect(listNames(['Christmas'])).toBe('Christmas');
    expect(listNames(['Christmas', 'Winter Wonderland'])).toBe('Christmas and Winter Wonderland');
    expect(listNames(['A', 'B', 'C'])).toBe('A, B and C');
  });

  it('has a glyph for every icon an experience may name', () => {
    for (const name of ICONS) expect(typeof SEASONAL_ICONS[name]).toBe('function');
    expect(ICONS[0]).toBe('snowflake'); // new ones are added after it
    expect(ICONS).toContain('rain');
  });

  it('the rain has a line for every rainfall setting', () => {
    for (const { id } of RAIN_INTENSITIES) {
      const s = rainStatus({ ...RAIN_DEFAULTS, intensity: id });
      expect([id, s.short, s.urgent]).toEqual([id, 'Raining', false]);
      expect(s.long).toMatch(/falling$/);
    }
    expect(rainStatus({ ...RAIN_DEFAULTS, intensity: 'nonsense' }).long).toBe('Rain is falling');
  });
});
