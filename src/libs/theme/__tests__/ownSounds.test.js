import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listOwnSounds, removeOwnSound, saveOwnSounds, setOwnSound } from '../ownSounds.js';
import { _resetSounds, ownSounds } from '../sounds.js';

const file = (name, bytes = 10) => new File(['x'.repeat(bytes)], name, { type: 'audio/wav' });
let seconds;

beforeEach(async () => {
  seconds = 0.2;
  vi.stubGlobal('window', { AudioContext: class {
    decodeAudioData = async () => {
      if (!seconds) throw new Error('no');
      return { duration: seconds };
    };
  } });
  _resetSounds();
  await saveOwnSounds({});
});

describe("the user's own sounds", () => {
  it('are kept, used, and put back one at a time or all together', async () => {
    await setOwnSound('select', file('tap.wav'));
    await setOwnSound('back', file('back.wav'));
    expect((await listOwnSounds()).select.name).toBe('tap.wav');
    expect(ownSounds.get('select')).toMatch(/^blob:/);
    await removeOwnSound('select');
    expect(Object.keys(await listOwnSounds())).toEqual(['back']);
    expect(ownSounds.get('select')).toBeUndefined();
    await removeOwnSound();
    expect(await listOwnSounds()).toEqual({});
  });

  it('must be short, small audio files', async () => {
    await expect(setOwnSound('select', file('big.wav', 1024 * 1024 + 1))).rejects.toThrow(/1 MB/);
    seconds = 9;
    await expect(setOwnSound('select', file('long.wav'))).rejects.toThrow(/5 seconds/);
    seconds = 0;
    await expect(setOwnSound('select', file('text.wav'))).rejects.toThrow(/WAV, MP3 or OGG/);
    expect(await listOwnSounds()).toEqual({});
  });
});
