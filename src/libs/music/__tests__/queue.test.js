import { describe, expect, it } from 'vitest';
import { EMPTY_QUEUE, createQueue, currentId, followLibrary, nextInQueue, playLast, playNext, previousInQueue, restoreQueue, setQueueShuffle } from '../queue';

const LIB = ['a', 'b', 'c', 'd', 'e'];

// Repeatable "random" numbers.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

/** Plays on to the end (or `max` songs); the ids in the order they played. */
function playThrough(queue, options = {}, max = 100) {
  const played = [currentId(queue)];
  let q = queue;
  while (played.length < max) {
    const step = nextInQueue(q, options);
    if (step.ended) break;
    q = step.queue;
    played.push(currentId(q));
  }
  return played;
}

describe('in order', () => {
  it('plays from the chosen song to the end, then stops at the first', () => {
    const q = createQueue(LIB, 2);
    expect(playThrough(q)).toEqual(['c', 'd', 'e']);
    const end = nextInQueue(createQueue(LIB, 4));
    expect(end.ended).toBe(true);
    expect(currentId(end.queue)).toBe('a');
  });

  it('goes round with repeat all, and back past the start', () => {
    expect(playThrough(createQueue(LIB, 3), { repeatAll: true }, 5)).toEqual(['d', 'e', 'a', 'b', 'c']);
    expect(currentId(previousInQueue(createQueue(LIB, 0), { repeatAll: true }))).toBe('e');
    expect(currentId(previousInQueue(createQueue(LIB, 0)))).toBe('a');
    expect(currentId(previousInQueue(createQueue(LIB, 3)))).toBe('c');
  });

  it('starts at the first song when none was chosen', () => {
    const q = createQueue(LIB, -1);
    expect(currentId(q)).toBeNull();
    expect(currentId(nextInQueue(q).queue)).toBe('a');
  });

  it('has nothing to play when empty', () => {
    expect(currentId(EMPTY_QUEUE)).toBeNull();
    expect(nextInQueue(EMPTY_QUEUE, { repeatAll: true }).ended).toBe(true);
    expect(previousInQueue(EMPTY_QUEUE)).toBe(EMPTY_QUEUE);
  });
});

describe('shuffled', () => {
  it('starts with the chosen song and plays every song once', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const played = playThrough(createQueue(LIB, 2, { shuffle: true, random: seeded(seed) }));
      expect(played[0]).toBe('c');
      expect([...played].sort()).toEqual(LIB);
    }
  });

  it('goes back to the song that played before', () => {
    const q = createQueue(LIB, 0, { shuffle: true, random: seeded(3) });
    const second = nextInQueue(q).queue;
    const third = nextInQueue(second).queue;
    expect(currentId(previousInQueue(third))).toBe(currentId(second));
  });

  it('never plays a song twice running when it goes round', () => {
    for (let seed = 1; seed <= 50; seed += 1) {
      const random = seeded(seed);
      const played = playThrough(createQueue(LIB, 0, { shuffle: true, random }), { repeatAll: true, random }, 40);
      played.forEach((id, i) => expect(id).not.toBe(played[i + 1]));
      expect(new Set(played.slice(5, 10)).size).toBe(5);
    }
  });

  it('repeats a single song', () => {
    expect(playThrough(createQueue(['a'], 0, { shuffle: true }), { repeatAll: true }, 3)).toEqual(['a', 'a', 'a']);
  });

  it('keeps the current song when turned on and off', () => {
    const on = setQueueShuffle(createQueue(LIB, 1), true, seeded(5));
    expect(currentId(on)).toBe('b');
    expect([...playThrough(on)].sort()).toEqual(LIB);
    const off = setQueueShuffle(nextInQueue(on).queue, false);
    const at = currentId(off);
    expect(playThrough(off)).toEqual(LIB.slice(LIB.indexOf(at)));
  });
});

describe('when the library changes', () => {
  it('keeps the same queue when its songs are all still there', () => {
    const q = createQueue(['b', 'd'], 0);
    expect(followLibrary(q, LIB)).toBe(q);
  });

  it('drops lost songs and keeps the place', () => {
    const q = followLibrary(createQueue(LIB, 2), ['b', 'c', 'e']);
    expect(playThrough(q)).toEqual(['c', 'e']);
  });

  it('plays the song that followed when the current one is lost', () => {
    expect(currentId(nextInQueue(followLibrary(createQueue(LIB, 2), ['a', 'b', 'd', 'e'])).queue)).toBe('d');
    expect(currentId(nextInQueue(followLibrary(createQueue(LIB, 0), ['b', 'c'])).queue)).toBe('b');
  });

  it('adds new songs to a whole-library queue only', () => {
    const more = ['a', 'a2', 'b', 'c', 'd', 'e'];
    expect(playThrough(followLibrary(createQueue(LIB, 0, { whole: true }), more))).toEqual(more);
    expect(playThrough(followLibrary(createQueue(LIB, 0), more))).toEqual(LIB);
  });

  it('keeps a shuffled order through a loss', () => {
    const q = createQueue(LIB, 0, { shuffle: true, random: seeded(9) });
    const before = playThrough(q).filter((id) => id !== 'c');
    expect(playThrough(followLibrary(q, ['a', 'b', 'd', 'e']))).toEqual(before);
  });
});

describe('adding songs', () => {
  it('plays one next, and one last', () => {
    const q = playLast(playNext(createQueue(LIB, 1), 'x'), 'y');
    expect(playThrough(q)).toEqual(['b', 'x', 'c', 'd', 'e', 'y']);
    expect(currentId(previousInQueue(q))).toBe('a');
  });

  it('works in a shuffled queue, and stays put when shuffle goes off', () => {
    const q = createQueue(LIB, 1, { shuffle: true, random: seeded(4) });
    const rest = playThrough(q).slice(1);
    const added = playLast(playNext(q, 'x'), 'y');
    expect(playThrough(added)).toEqual(['b', 'x', ...rest, 'y']);
    expect(playThrough(setQueueShuffle(added, false))).toEqual(['b', 'x', 'c', 'd', 'e', 'y']);
  });

  it('starts an empty queue', () => {
    const q = playLast(playNext(EMPTY_QUEUE, 'x'), 'y');
    expect(currentId(q)).toBeNull();
    expect(playThrough(nextInQueue(q).queue)).toEqual(['x', 'y']);
  });

  it('keeps online songs when the library changes', () => {
    const q = playNext(createQueue(LIB, 0, { whole: true }), 'x:1');
    expect(playThrough(followLibrary(q, ['a', 'c'], { online: ['x:1'] }))).toEqual(['a', 'x:1', 'c']);
    expect(playThrough(followLibrary(q, []))).toEqual([null]);
  });
});

describe('restoring', () => {
  it('brings back the order and the place', () => {
    const q = nextInQueue(createQueue(LIB, 0, { shuffle: true, random: seeded(2) })).queue;
    const back = restoreQueue(JSON.parse(JSON.stringify(q)), LIB);
    expect(playThrough(back)).toEqual(playThrough(q));
  });

  it('refuses anything malformed', () => {
    for (const bad of [null, {}, { ids: ['a'], order: [1], pos: 0 }, { ids: ['a', 'b'], order: [0, 0], pos: 0 }, { ids: ['a'], order: [0], pos: 4 }]) {
      expect(restoreQueue(bad, LIB)).toBe(EMPTY_QUEUE);
    }
  });
});
