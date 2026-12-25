import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchDay } from '../clock.js';

// A page whose visibility the test controls.
function fakeDocument() {
  const listeners = new Set();
  return {
    visibilityState: 'visible',
    addEventListener: (type, fn) => type === 'visibilitychange' && listeners.add(fn),
    removeEventListener: (type, fn) => listeners.delete(fn),
    set(state) {
      this.visibilityState = state;
      for (const fn of [...listeners]) fn();
    },
    get listening() {
      return listeners.size;
    },
  };
}

describe('watching the date', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('looks again just after local midnight, with nothing in between', () => {
    vi.setSystemTime(new Date(2026, 11, 24, 23, 58, 0));
    const onCheck = vi.fn();
    const stop = watchDay({ onCheck, doc: fakeDocument() });
    vi.advanceTimersByTime(60 * 1000);
    expect(onCheck).not.toHaveBeenCalled();
    vi.advanceTimersByTime(61 * 1000);
    expect(onCheck).toHaveBeenCalledWith('midnight', '2026-12-25');
    expect(onCheck).toHaveBeenCalledTimes(1);
    stop();
  });

  it('checks at least hourly (a changed clock or time zone, a late timer), but only reports a new date', () => {
    vi.setSystemTime(new Date(2026, 11, 26, 9, 0, 0));
    const onCheck = vi.fn();
    const stop = watchDay({ onCheck, doc: fakeDocument() });
    vi.advanceTimersByTime(3 * 3600 * 1000);
    expect(onCheck).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(1); // one timer, never more
    // The computer's clock is set forward a day (or it woke from sleep): within the hour.
    vi.setSystemTime(new Date(2026, 11, 27, 12, 0, 0));
    vi.advanceTimersByTime(3600 * 1000);
    expect(onCheck).toHaveBeenCalledWith('midnight', '2026-12-27');
    stop();
  });

  it('looks at once when the tab is shown again', () => {
    vi.setSystemTime(new Date(2026, 11, 26, 22, 0, 0));
    const doc = fakeDocument();
    const onCheck = vi.fn();
    const stop = watchDay({ onCheck, doc });
    doc.set('hidden');
    expect(onCheck).not.toHaveBeenCalled();
    vi.setSystemTime(new Date(2026, 11, 27, 8, 0, 0)); // a hidden tab's timers were held back
    doc.set('visible');
    expect(onCheck).toHaveBeenCalledWith('visible', '2026-12-27');
    stop();
  });

  it('stops: no timer, no listener', () => {
    const doc = fakeDocument();
    const stop = watchDay({ onCheck: vi.fn(), doc });
    expect(doc.listening).toBe(1);
    stop();
    expect(doc.listening).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
