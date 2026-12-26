// What the rain adds to the homepage while it falls (rainHome.jsx: rainHomeParts, useRainHome's
// pure part): its line on the Dynamic Island, its Pause/Resume button there and in Control
// Center, and its word on the Seasons tile.
import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import { rainHomeParts, rainStatus } from '../rainHome.jsx';
import { RAIN_DEFAULTS } from '../../../libs/rain/prefs.js';

const running = { running: true, renderer: 'webgl', why: null, quality: 'high', still: false, paused: false };

describe('the rain on the homepage', () => {
  it('adds nothing unless it’s part of what’s on and running', () => {
    expect(rainHomeParts(false, RAIN_DEFAULTS, running)).toBeNull();
    expect(rainHomeParts(true, RAIN_DEFAULTS, { ...running, running: false })).toBeNull();
    expect(rainHomeParts(true, RAIN_DEFAULTS, null)).toBeNull();
  });

  it('while it rains: its line by the rainfall, and a Pause button that pauses it', () => {
    const set = vi.fn();
    const parts = rainHomeParts(true, RAIN_DEFAULTS, running, set);
    expect(parts).toMatchObject({ status: { short: 'Raining', long: 'Rain is falling' }, urgent: false, tile: null });
    expect(parts.status).not.toHaveProperty('urgent');
    expect(parts.actions).toHaveLength(1);
    expect(parts.actions[0]).toMatchObject({ id: 'pause-rain', primary: true, label: 'Pause rain' });
    expect(parts.actions[0].icon).toBeTruthy();
    parts.actions[0].onClick();
    expect(set).toHaveBeenCalledWith({ paused: true });
    for (const [intensity, long] of [
      ['drizzle', 'A drizzle is falling'],
      ['light', 'Light rain is falling'],
      ['heavy', 'Heavy rain is falling'],
    ]) {
      expect(rainHomeParts(true, { ...RAIN_DEFAULTS, intensity }, running).status.long).toBe(long);
    }
  });

  it('paused: it says so first (in place of the experience’s own line), on the tile too, and Resume carries on', () => {
    const set = vi.fn();
    const paused = { ...RAIN_DEFAULTS, paused: true };
    const parts = rainHomeParts(true, paused, { ...running, paused: true }, set);
    expect(parts).toMatchObject({ status: { short: 'Paused', long: 'Rain paused' }, urgent: true, tile: 'Paused' });
    expect(parts.actions[0]).toMatchObject({ id: 'pause-rain', label: 'Resume rain' });
    expect(parts.actions[0].icon).not.toBe(rainHomeParts(true, RAIN_DEFAULTS, running).actions[0].icon); // a play icon, not pause
    parts.actions[0].onClick();
    expect(set).toHaveBeenCalledWith({ paused: false });
    expect(rainStatus(paused)).toEqual({ short: 'Paused', long: 'Rain paused', urgent: true });
  });
});
