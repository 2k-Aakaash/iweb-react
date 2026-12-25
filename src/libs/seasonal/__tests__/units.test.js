import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUnits } from '../units.js';

// A unit's module, recording what's done to it. activate and deactivate take their duration.
function fakeModule(log, { activateFails = false, createFails = false } = {}) {
  let made = 0;
  return {
    default: {
      create({ id, config }) {
        if (createFails) throw new Error('no GPU');
        made += 1;
        const n = made;
        const tag = `${id}#${n}`;
        log.push(['create', tag, config]);
        return {
          activate: ({ duration }) => {
            log.push(['activate', tag, duration]);
            if (activateFails) return Promise.reject(new Error('context lost'));
            return new Promise((resolve) => setTimeout(resolve, duration));
          },
          update: (c) => log.push(['update', tag, c]),
          pause: () => log.push(['pause', tag]),
          resume: () => log.push(['resume', tag]),
          deactivate: ({ duration }) => {
            log.push(['deactivate', tag, duration]);
            return new Promise((resolve) => setTimeout(resolve, duration));
          },
          dispose: () => log.push(['dispose', tag]),
        };
      },
    },
  };
}

const unit = (id, load, over = {}) => ({ id, load, config: { level: 1 }, enterDelay: 0, enterDuration: 100, exitDuration: 200, ...over });
const kinds = (log) => log.map((e) => `${e[0]} ${e[1]}`);

describe('unit lifecycle', () => {
  let log;
  let warn;
  let units;
  beforeEach(() => {
    vi.useFakeTimers();
    log = [];
    warn = vi.fn();
    units = createUnits({ warn });
  });
  afterEach(() => {
    units.dispose();
    vi.useRealTimers();
  });

  it('loads, enters, and is active (initial activation)', async () => {
    const load = vi.fn(async () => fakeModule(log));
    units.set([unit('effect:snow', load)]);
    expect(units.state('effect:snow')).toBe('loading');
    await vi.advanceTimersByTimeAsync(0);
    expect(units.state('effect:snow')).toBe('entering');
    await vi.advanceTimersByTimeAsync(100);
    expect(units.state('effect:snow')).toBe('active');
    expect(kinds(log)).toEqual(['create effect:snow#1', 'activate effect:snow#1']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('leaves gracefully, then gives everything back (deactivation)', async () => {
    units.set([unit('effect:snow', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(100);
    units.set([]);
    expect(units.state('effect:snow')).toBe('exiting');
    expect(units.has('effect:snow')).toBe(false);
    await vi.advanceTimersByTimeAsync(199);
    expect(log.at(-1)[0]).toBe('deactivate');
    await vi.advanceTimersByTimeAsync(1);
    expect(units.state('effect:snow')).toBeNull();
    expect(kinds(log).slice(-2)).toEqual(['deactivate effect:snow#1', 'dispose effect:snow#1']);
    expect(units.snapshot()).toEqual({});
  });

  it('runs one instance however often it’s asked for; new config is an update', async () => {
    const mod = fakeModule(log);
    units.set([unit('effect:snow', async () => mod)]);
    units.set([unit('effect:snow', async () => mod)]);
    await vi.advanceTimersByTimeAsync(100);
    units.set([unit('effect:snow', async () => mod)]); // same config: nothing to do
    units.set([unit('effect:snow', async () => mod, { config: { level: 0.5 } })]);
    expect(kinds(log)).toEqual(['create effect:snow#1', 'activate effect:snow#1', 'update effect:snow#1']);
    expect(log.at(-1)[2]).toEqual({ level: 0.5 });
  });

  it('comes and goes again and again without leaking (repeated activation)', async () => {
    const mod = fakeModule(log);
    for (let i = 0; i < 5; i += 1) {
      units.set([unit('effect:snow', async () => mod)]);
      await vi.advanceTimersByTimeAsync(100);
      units.set([]);
      await vi.advanceTimersByTimeAsync(200);
    }
    const creates = log.filter((e) => e[0] === 'create').length;
    const disposes = log.filter((e) => e[0] === 'dispose').length;
    expect(creates).toBe(5);
    expect(disposes).toBe(5);
    expect(units.snapshot()).toEqual({});
  });

  it('asked for again on its way out, it comes back: no second instance, no dispose (interrupted)', async () => {
    units.set([unit('effect:snow', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(100);
    units.set([]);
    await vi.advanceTimersByTimeAsync(80);
    units.set([unit('effect:snow', async () => fakeModule(log), { config: { level: 0.7 } })]);
    expect(units.state('effect:snow')).toBe('entering');
    await vi.advanceTimersByTimeAsync(400);
    expect(units.state('effect:snow')).toBe('active');
    expect(kinds(log)).toEqual([
      'create effect:snow#1', 'activate effect:snow#1', 'deactivate effect:snow#1', 'update effect:snow#1', 'activate effect:snow#1',
    ]);
  });

  it('dropped while waiting or loading, it never starts', async () => {
    const load = vi.fn(async () => fakeModule(log));
    units.set([unit('effect:snow', load, { enterDelay: 500 })]);
    expect(units.state('effect:snow')).toBe('waiting');
    units.set([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).not.toHaveBeenCalled();

    // Dropped in the same moment: not even fetched.
    const never = vi.fn(async () => fakeModule(log));
    units.set([unit('experience:christmas', never)]);
    units.set([]);
    await vi.advanceTimersByTimeAsync(0);
    expect(never).not.toHaveBeenCalled();

    // Dropped while its module is on its way: when it arrives, nothing is made of it.
    let arrive;
    units.set([unit('experience:christmas', () => new Promise((r) => { arrive = r; }))]);
    await vi.advanceTimersByTimeAsync(0);
    units.set([]);
    arrive(fakeModule(log));
    await vi.advanceTimersByTimeAsync(1000);
    expect(log).toEqual([]);
    expect(units.snapshot()).toEqual({});
  });

  it('a delay before leaving (decorations wait for the snow), cancelled if it’s wanted again', async () => {
    units.set([unit('experience:christmas', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(100);
    units.set([], { exitDelay: () => 300 });
    await vi.advanceTimersByTimeAsync(299);
    expect(units.state('experience:christmas')).toBe('active');
    units.set([unit('experience:christmas', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(units.state('experience:christmas')).toBe('active');
    expect(log.some((e) => e[0] === 'deactivate')).toBe(false);
    units.set([], { exitDelay: () => 300 });
    await vi.advanceTimersByTimeAsync(300);
    expect(units.state('experience:christmas')).toBe('exiting');
  });

  it('a module that fails leaves its unit failed and off, and the rest untouched (failed load)', async () => {
    units.set([
      unit('experience:broken', async () => {
        throw new Error('chunk failed to load');
      }),
      unit('effect:snow', async () => fakeModule(log)),
    ]);
    await vi.advanceTimersByTimeAsync(100);
    expect(units.state('experience:broken')).toBe('failed');
    expect(units.error('experience:broken')).toMatch(/chunk failed/);
    expect(units.state('effect:snow')).toBe('active');
    expect(warn).toHaveBeenCalled();
    // Still asked for: it isn't retried on every evaluation…
    units.set([unit('experience:broken', async () => fakeModule(log)), unit('effect:snow', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(100);
    expect(units.state('experience:broken')).toBe('failed');
    // …but asked for afresh later, it tries again.
    units.set([unit('effect:snow', async () => fakeModule(log))]);
    units.set([unit('experience:broken', async () => fakeModule(log)), unit('effect:snow', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(100);
    expect(units.state('experience:broken')).toBe('active');
  });

  it('fails cleanly when its module can’t start or can’t come in', async () => {
    units.set([unit('effect:a', async () => fakeModule(log, { createFails: true })), unit('effect:b', async () => fakeModule(log, { activateFails: true }))]);
    await vi.advanceTimersByTimeAsync(100);
    expect(units.state('effect:a')).toBe('failed');
    expect(units.state('effect:b')).toBe('failed');
    expect(kinds(log)).toEqual(['create effect:b#1', 'activate effect:b#1', 'dispose effect:b#1']); // given back
    expect(() => units.set([unit('effect:c', async () => ({ default: {} }))])).not.toThrow();
    await vi.advanceTimersByTimeAsync(0);
    expect(units.error('effect:c')).toMatch(/no create/);
  });

  it('pauses while the tab is hidden, and resumes (visibility)', async () => {
    units.set([unit('effect:snow', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(100);
    units.pause();
    units.pause();
    // A unit starting while hidden starts paused.
    units.set([unit('effect:snow', async () => fakeModule(log)), unit('experience:christmas', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(0);
    units.resume();
    expect(kinds(log)).toEqual([
      'create effect:snow#1', 'activate effect:snow#1', 'pause effect:snow#1',
      'create experience:christmas#1', 'pause experience:christmas#1', 'activate experience:christmas#1',
      'resume effect:snow#1', 'resume experience:christmas#1',
    ]);
  });

  it('gives everything back at once when disposed, and ignores what arrives later (disposal)', async () => {
    let arrive;
    units.set([unit('effect:snow', async () => fakeModule(log)), unit('experience:christmas', () => new Promise((r) => { arrive = r; }))]);
    await vi.advanceTimersByTimeAsync(50);
    units.dispose();
    arrive(fakeModule(log));
    await vi.advanceTimersByTimeAsync(1000);
    expect(kinds(log)).toEqual(['create effect:snow#1', 'activate effect:snow#1', 'dispose effect:snow#1']);
    units.set([unit('effect:snow', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toHaveLength(3);
  });

  it('reports every state change', async () => {
    const seen = [];
    const u = createUnits({ onChange: (s) => seen.push(s['effect:snow'] ?? 'gone') });
    u.set([unit('effect:snow', async () => fakeModule(log))]);
    await vi.advanceTimersByTimeAsync(100);
    u.set([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(seen).toEqual(['loading', 'entering', 'active', 'exiting', 'gone']);
    u.dispose();
  });
});
