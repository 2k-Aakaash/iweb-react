import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { focusPref } from '../../controlcenter/ccPrefs.js';
import { _resetSounds, noteInput, ownSounds, playUiSound, previewUiSound, SOUND_EVENTS, themedSounds, themeSoundsPref, themeVolumePref } from '../sounds.js';

let played; // [event or 'mine:<event>', gain]
const wait = (ms) => vi.advanceTimersByTimeAsync(ms);
const names = () => played.map(([name]) => name);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  played = [];
  vi.stubGlobal('window', {
    AudioContext: class {
      state = 'running';
      currentTime = 0;
      destination = {};
      decodeAudioData = async (data) => ({ name: data });
      createGain = () => ({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {} }, connect: (next) => next });
      createBufferSource() {
        const source = { connect: (gain) => { source.gain = gain; return gain; }, start: () => played.push([source.buffer.name, source.gain.gain.value]) };
        return source;
      }
    },
  });
  vi.stubGlobal('fetch', async (url) => ({ arrayBuffer: async () => url }));
  _resetSounds();
  themedSounds.set(Object.fromEntries(SOUND_EVENTS.map((e) => [e, e])));
  ownSounds.set({});
  themeSoundsPref.set(true);
  themeVolumePref.set(0.6);
  focusPref.set(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('interface sounds', () => {
  it('play one sound for one action: the one that says most', async () => {
    playUiSound('back');
    playUiSound('panelClose');
    playUiSound('select');
    await wait(50);
    expect(names()).toEqual(['panelClose']);
  });

  it('let a window that opens a little later take over from the click, but not the reverse', async () => {
    playUiSound('select');
    await wait(100);
    playUiSound('open');
    await wait(100);
    playUiSound('select');
    await wait(50);
    expect(names()).toEqual(['select', 'open']);
  });

  it('keep "move" quiet and to about 12 a second', async () => {
    for (let i = 0; i < 100; i++) {
      playUiSound('move');
      await wait(10);
    }
    expect(played.length).toBeGreaterThan(8);
    expect(played.length).toBeLessThanOrEqual(12);
    expect(played[0][1]).toBeCloseTo(0.3);
  });

  it('are silent when turned off, at volume 0, and without a theme that has any', async () => {
    themeSoundsPref.set(false);
    playUiSound('select');
    themeSoundsPref.set(true);
    themeVolumePref.set(0);
    playUiSound('select');
    themeVolumePref.set(0.6);
    themedSounds.set({});
    ownSounds.set({ select: 'mine' });
    playUiSound('select');
    await wait(50);
    expect(played).toEqual([]);
  });

  it("use the user's own sound in place of the theme's", async () => {
    ownSounds.set({ select: 'mine' });
    playUiSound('select');
    await wait(400);
    playUiSound('open');
    await wait(50);
    previewUiSound('select');
    await wait(50);
    expect(names()).toEqual(['mine', 'open', 'mine']);
  });

  it('in Focus, only answer a click or a key', async () => {
    focusPref.set(true);
    playUiSound('alert');
    await wait(50);
    noteInput();
    playUiSound('notification');
    playUiSound('move');
    await wait(50);
    expect(played).toEqual([]);
    playUiSound('select');
    await wait(50);
    expect(names()).toEqual(['select']);
  });
});
