import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTrackPlayer } from '../trackPlayer';

// Stands in for a Howl: the test says when it loads, plays, ends or fails.
class FakeSound {
  constructor(options) {
    this.options = options;
    this.calls = [];
    this.at = 0;
    this.level = options.volume;
    this.unloaded = false;
  }

  play() { this.calls.push('play'); }
  pause() { this.calls.push('pause'); }
  unload() { this.unloaded = true; }
  duration() { return 100; }
  seek(to) {
    if (to === undefined) return this.at;
    this.calls.push(`seek ${to}`);
    this.at = to;
    return this;
  }

  volume() { return this.level; }
  fade(from, to) {
    this.calls.push(`fade ${from}-${to}`);
    this.level = to;
  }

  starts() {
    this.options.onload();
    this.options.onplay();
  }
}

const track = (name) => ({ id: name, title: name, file: { name: `${name}.mp3` } });
const later = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

let sounds;
let events;
let open;
let player;
let openStream;
let loaded;
let connected;

beforeEach(() => {
  vi.useFakeTimers();
  sounds = [];
  events = [];
  open = new Set();
  loaded = 0;
  connected = true;
  player = createTrackPlayer({
    createSound: (options) => {
      const sound = new FakeSound(options);
      sounds.push(sound);
      return sound;
    },
    loadedOf: () => loaded,
    isOnline: () => connected,
    openSource: (t, options) => {
      if (t.source) return openStream(t, options);
      if (!t.file) return null;
      const url = `blob:${t.id}`;
      open.add(url);
      return { url, format: 'mp3', close: () => open.delete(url) };
    },
  });
  player.setHandlers({
    onStart: (t, at) => events.push(`start ${t.id} ${at}`),
    onLoad: (d) => events.push(`load ${d}`),
    onWaiting: (on) => events.push(on ? 'waiting' : 'ready'),
    onPlaying: () => events.push('playing'),
    onPaused: (at) => events.push(`paused ${at}`),
    onEnd: () => events.push('end'),
    onError: ({ track: t, reason, auto }) => events.push(`error ${t.id} ${reason} ${auto}`),
  });
});

afterEach(() => vi.useRealTimers());

describe('playing', () => {
  it('loads, fades in to full, and reports it', async () => {
    expect(await player.play(track('a'))).toBe('started');
    expect(player.status()).toBe('loading');
    expect(sounds[0].options).toMatchObject({ src: ['blob:a'], format: ['mp3'], html5: false, volume: 0 });
    sounds[0].starts();
    expect(sounds[0].calls).toEqual(['play', 'fade 0-1']);
    expect(events).toEqual(['start a 0', 'load 100', 'playing']);
  });

  it('resumes from a position, set before it plays', async () => {
    await player.play(track('a'), { startAt: 42 });
    expect(sounds[0].calls).toEqual(['seek 42', 'play']);
    expect(events[0]).toBe('start a 42');
  });

  it('lets go of the last sound and its URL', async () => {
    await player.play(track('a'));
    await player.play(track('b'));
    expect(sounds[0].unloaded).toBe(true);
    expect([...open]).toEqual(['blob:b']);
    player.release();
    expect(sounds[1].unloaded).toBe(true);
    expect(open.size).toBe(0);
  });
});

describe('overlapping requests', () => {
  it('plays only the latest', async () => {
    const first = later();
    const second = later();
    const a = player.play(track('a'), { prepare: () => first.promise });
    const b = player.play(track('b'), { prepare: () => second.promise });
    second.resolve(true);
    expect(await b).toBe('started');
    first.resolve(true);
    expect(await a).toBe('superseded');
    expect(sounds).toHaveLength(1);
    expect(events).toEqual(['start b 0']);
  });

  it('ignores a replaced sound that calls back late', async () => {
    await player.play(track('a'));
    await player.play(track('b'));
    sounds[0].starts();
    sounds[0].options.onend();
    sounds[0].options.onloaderror();
    expect(events).toEqual(['start a 0', 'start b 0']);
    expect(sounds[1].unloaded).toBe(false);
  });

  it('keeps the last song playing until the files are ready, or if they are refused', async () => {
    await player.play(track('a'));
    sounds[0].starts();
    const wait = later();
    const b = player.play(track('b'), { prepare: () => wait.promise });
    expect(sounds[0].unloaded).toBe(false);
    wait.resolve(false);
    expect(await b).toBe('refused');
    expect(player.status()).toBe('playing');
    expect(await player.play(track('b'), { prepare: () => Promise.reject(new Error('no')) })).toBe('refused');
  });

  it('is cancelled by release', async () => {
    const wait = later();
    const a = player.play(track('a'), { prepare: () => wait.promise });
    player.release();
    wait.resolve(true);
    expect(await a).toBe('superseded');
    expect(sounds).toHaveLength(0);
  });
});

describe('play and pause', () => {
  beforeEach(async () => {
    await player.play(track('a'));
    sounds[0].starts();
    sounds[0].at = 7;
    sounds[0].calls = [];
    events = [];
  });

  it('shows Pause at once, and pauses after the fade', () => {
    player.toggle();
    expect(events).toEqual(['paused 7']);
    expect(sounds[0].calls).toEqual(['fade 1-0']);
    vi.advanceTimersByTime(300);
    expect(sounds[0].calls).toEqual(['fade 1-0', 'pause']);
    player.toggle();
    sounds[0].options.onplay();
    expect(sounds[0].calls.slice(2)).toEqual(['play', 'fade 0-1']);
    expect(events).toEqual(['paused 7', 'playing']);
  });

  it('carries on when clicked again during the fade', () => {
    player.toggle();
    vi.advanceTimersByTime(100);
    player.toggle();
    vi.advanceTimersByTime(1000);
    expect(sounds[0].calls).not.toContain('pause');
    expect(player.status()).toBe('playing');
    expect(events).toEqual(['paused 7', 'playing']);
  });

  it('does not move on when a song ends while pausing', () => {
    player.toggle();
    sounds[0].options.onend();
    vi.advanceTimersByTime(1000);
    expect(events).toEqual(['paused 7']);
    expect(sounds[0].calls).not.toContain('pause');
  });

  it('stops between two songs when Pause is clicked', async () => {
    sounds[0].options.onend();
    await player.play(track('b'), { auto: true });
    player.toggle();
    sounds[1].starts();
    expect(events).toEqual(['end', 'start b 0', 'paused 0']);
    expect(player.status()).toBe('idle');
  });

  it('seeks only in a loaded song', async () => {
    expect(player.seek(20)).toBe(true);
    expect(player.position()).toBe(20);
    await player.play(track('b'));
    expect(player.seek(20)).toBe(false);
  });
});

it('ignores Play while the first song is on its way', async () => {
  expect(player.toggle()).toBe('idle');
  await player.play(track('a'));
  player.toggle();
  sounds[0].starts();
  expect(events).toEqual(['start a 0', 'load 100', 'playing']);
});

describe('errors', () => {
  it('reports a file that is not there', async () => {
    expect(await player.play({ id: 'x', title: 'x', file: null })).toBe('failed');
    expect(events).toEqual(['start x 0', 'error x missing false']);
  });

  it('reports a file that does not load, and lets it go', async () => {
    await player.play(track('a'), { auto: true });
    sounds[0].options.onloaderror();
    expect(events).toEqual(['start a 0', 'error a load true']);
    expect(open.size).toBe(0);
    expect(player.status()).toBe('idle');
  });

  it('can try again after the browser blocks playing', async () => {
    await player.play(track('a'));
    sounds[0].options.onplayerror();
    expect(events).toEqual(['start a 0', 'error a blocked false']);
    player.toggle();
    expect(sounds[0].calls).toEqual(['play', 'play']);
  });
});

describe('streams', () => {
  const song = { id: 'x:1', source: 'x', title: 'song' };
  const failure = (reason) => Object.assign(new Error(reason), { reason });
  let opened;

  beforeEach(() => {
    opened = [];
    openStream = vi.fn(async (t, { retry }) => {
      opened.push(retry);
      return { url: `https://x/${opened.length}`, format: 'mp3', stream: true };
    });
  });

  it('plays in HTML5 mode, and says when it is loading', async () => {
    await player.play(song);
    expect(sounds[0].options).toMatchObject({ src: ['https://x/1'], html5: true });
    sounds[0].starts();
    expect(events).toEqual(['start x:1 0', 'waiting', 'load 100', 'ready', 'playing']);
  });

  it('cancels a source that is still being looked up', async () => {
    let signal;
    const wait = later();
    openStream = (t, options) => {
      signal = options.signal;
      return wait.promise;
    };
    const a = player.play(song);
    const b = player.play(track('b'));
    expect(signal.aborted).toBe(true);
    wait.resolve({ url: 'https://x/late', format: 'mp3', stream: true });
    expect(await a).toBe('superseded');
    expect(await b).toBe('started');
    expect(sounds).toHaveLength(1);
    expect(events).not.toContain('error x:1 load false');
  });

  it('opens a broken stream again, once, from where it was', async () => {
    await player.play(song);
    sounds[0].starts();
    sounds[0].at = 33;
    sounds[0].options.onloaderror();
    await vi.advanceTimersByTimeAsync(0);
    expect(opened).toEqual([false, true]);
    expect(sounds[0].unloaded).toBe(true);
    expect(sounds[1].calls.slice(0, 2)).toEqual(['seek 33', 'play']);
    sounds[1].options.onloaderror();
    await vi.advanceTimersByTimeAsync(0);
    expect(opened).toHaveLength(2);
    expect(events.slice(-3)).toEqual(['ready', 'paused 0', 'error x:1 load false']);
  });

  it('opens it again later if it breaks a second time', async () => {
    await player.play(song);
    sounds[0].starts();
    sounds[0].options.onloaderror();
    await vi.advanceTimersByTimeAsync(0);
    sounds[1].starts();
    // It plays on for a while (moving, so the watch is content).
    for (let i = 1; i <= 12; i += 1) {
      sounds[1].at = i;
      vi.advanceTimersByTime(1000);
    }
    sounds[1].options.onloaderror();
    await vi.advanceTimersByTimeAsync(0);
    expect(opened).toEqual([false, true, true]);
  });

  it('leaves a paused stream that expired until Play', async () => {
    await player.play(song);
    sounds[0].starts();
    player.toggle();
    vi.advanceTimersByTime(400);
    sounds[0].options.onloaderror();
    expect(opened).toEqual([false]);
    expect(events.some((e) => e.startsWith('error'))).toBe(false);
    expect(player.toggle()).toBe('idle');
  });

  it('notices a stall, then gives up on it', async () => {
    await player.play(song);
    sounds[0].starts();
    sounds[0].at = 5;
    events = [];
    await vi.advanceTimersByTimeAsync(3000);
    expect(events).toEqual(['waiting']);
    await vi.advanceTimersByTimeAsync(29000);
    expect(opened).toEqual([false, true]);
    await vi.advanceTimersByTimeAsync(27000);
    expect(events.at(-1)).toBe('error x:1 timeout false');
    expect(player.status()).toBe('idle');
  });

  it('gives up sooner without a connection', async () => {
    await player.play(song);
    sounds[0].starts();
    connected = false;
    openStream = () => Promise.reject(failure('offline'));
    await vi.advanceTimersByTimeAsync(7000);
    expect(events.at(-1)).toBe('error x:1 offline false');
  });

  it('waits for a slow stream that is still arriving', async () => {
    await player.play(song);
    for (let i = 0; i < 60; i += 1) {
      loaded += 0.5;
      await vi.advanceTimersByTimeAsync(1000);
    }
    expect(player.status()).toBe('loading');
    expect(opened).toEqual([false]);
    await vi.advanceTimersByTimeAsync(26000);
    expect(opened).toEqual([false, true]);
  });

  it('passes on why a source could not be opened', async () => {
    openStream = () => Promise.reject(failure('gone'));
    expect(await player.play(song, { auto: true })).toBe('failed');
    expect(events).toEqual(['start x:1 0', 'waiting', 'ready', 'error x:1 gone true']);
  });

  it('stops a loading stream when Play is clicked again', async () => {
    await player.play(song);
    player.toggle();
    expect(player.status()).toBe('idle');
    expect(events.at(-1)).toBe('ready');
  });
});

it('shows Play when the next song is refused after the last one ended', async () => {
  await player.play(track('a'));
  sounds[0].starts();
  sounds[0].options.onend();
  expect(await player.play(track('b'), { prepare: async () => false })).toBe('refused');
  expect(events.at(-1)).toBe('paused 0');
});
