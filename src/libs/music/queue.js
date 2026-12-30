// The play queue: which songs play, in what order. It's a snapshot taken when the user starts
// something, so browsing the Music window never changes what plays next. Plain immutable data
// and pure functions; Music.jsx holds the current one in a ref.
//
//   { ids, order, pos }   ids: the songs as listed · order: positions in ids, in playing
//                         order · pos: where we are in order (-1: before the first song)
//   whole                 the queue is the whole library, so songs added to it join

export const EMPTY_QUEUE = Object.freeze({ ids: [], order: [], pos: -1, shuffle: false, whole: false });

const inOrder = (length) => Array.from({ length }, (_, i) => i);

function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Every position once, `first` leading (when there is one). */
function shuffledFrom(length, first, random) {
  const rest = shuffled(inOrder(length).filter((i) => i !== first), random);
  return first >= 0 ? [first, ...rest] : rest;
}

/** A queue of `ids`, at the song in position `start` (-1: none yet, so Next plays the first). */
export function createQueue(ids, start = 0, { shuffle = false, whole = false, random = Math.random } = {}) {
  const at = start >= 0 && start < ids.length ? start : -1;
  return {
    ids: [...ids],
    order: shuffle ? shuffledFrom(ids.length, at, random) : inOrder(ids.length),
    pos: shuffle && at >= 0 ? 0 : at,
    shuffle,
    whole,
  };
}

/** The current song's id, or null. */
export const currentId = (queue) => queue.ids[queue.order[queue.pos]] ?? null;

/** Turns shuffle on or off around the current song, which stays current. */
export function setQueueShuffle(queue, shuffle, random = Math.random) {
  if (queue.shuffle === shuffle) return queue;
  return createQueue(queue.ids, queue.order[queue.pos] ?? -1, { shuffle, whole: queue.whole, random });
}

/**
 * The next song. At the end: with repeatAll, round again (in a new order when shuffled, never
 * the same song twice in a row); otherwise `ended`, with the queue back at its first song.
 */
export function nextInQueue(queue, { repeatAll = false, random = Math.random } = {}) {
  const { ids, order, pos, shuffle } = queue;
  if (!ids.length) return { queue, ended: true };
  if (pos + 1 < order.length) return { queue: { ...queue, pos: pos + 1 }, ended: false };
  if (!repeatAll) return { queue: { ...queue, pos: 0 }, ended: true };
  if (!shuffle) return { queue: { ...queue, pos: 0 }, ended: false };
  const again = shuffled(inOrder(ids.length), random);
  if (again.length > 1 && again[0] === order[pos]) again.push(again.shift());
  return { queue: { ...queue, order: again, pos: 0 }, ended: false };
}

/** The previous song; at the start, the last one with repeatAll, otherwise the first again. */
export function previousInQueue(queue, { repeatAll = false } = {}) {
  if (!queue.ids.length) return queue;
  if (queue.pos > 0) return { ...queue, pos: queue.pos - 1 };
  return { ...queue, pos: repeatAll ? queue.order.length - 1 : 0 };
}

/** `id` plays after the current song. */
export function playNext(queue, id) {
  if (!queue.ids.length) return createQueue([id], -1, { shuffle: queue.shuffle });
  // Beside the current song in the listed order too, so it stays there when shuffle goes off.
  const at = (queue.order[queue.pos] ?? -1) + 1;
  const order = queue.order.map((i) => (i >= at ? i + 1 : i));
  return {
    ...queue,
    ids: [...queue.ids.slice(0, at), id, ...queue.ids.slice(at)],
    order: [...order.slice(0, queue.pos + 1), at, ...order.slice(queue.pos + 1)],
    whole: false,
  };
}

/** `id` plays after everything else. */
export function playLast(queue, id) {
  if (!queue.ids.length) return playNext(queue, id);
  return { ...queue, ids: [...queue.ids, id], order: [...queue.order, queue.ids.length], whole: false };
}

/** A saved queue, checked, with only the songs still `known`; EMPTY_QUEUE if it's no use. */
export function restoreQueue(saved, known) {
  const { ids, order, pos, shuffle } = saved ?? {};
  if (!Array.isArray(ids) || !Array.isArray(order) || !ids.length || order.length !== ids.length) return EMPTY_QUEUE;
  if (new Set(order).size !== ids.length || !order.every((i) => Number.isInteger(i) && i >= 0 && i < ids.length)) return EMPTY_QUEUE;
  if (!Number.isInteger(pos) || pos < -1 || pos >= ids.length) return EMPTY_QUEUE;
  return keepInQueue({ ids, order, pos, shuffle: Boolean(shuffle), whole: false }, known);
}

/**
 * The queue after the library changed to `ids`: lost songs leave it, new ones join a `whole`
 * one. `online`: songs that aren't in the library, and stay.
 */
export function followLibrary(queue, ids, { online = [], random = Math.random } = {}) {
  const kept = keepInQueue(queue, online.length ? [...ids, ...online] : ids);
  if (!queue.whole || kept.ids.length === ids.length) return kept;
  return createQueue(ids, ids.indexOf(currentId(kept)), { shuffle: queue.shuffle, whole: true, random });
}

/**
 * Drops songs that aren't in `ids`, keeping the order and the place. If the current song went,
 * the place is just before the song that followed it, so Next plays that one.
 */
function keepInQueue(queue, ids) {
  const known = new Set(ids);
  if (queue.ids.every((id) => known.has(id))) return queue;
  const moved = new Map(); // old position in ids -> new one
  const kept = [];
  queue.ids.forEach((id, i) => {
    if (known.has(id)) moved.set(i, kept.push(id) - 1);
  });
  const upToHere = queue.order.slice(0, queue.pos + 1).filter((i) => moved.has(i)).length;
  return {
    ...queue,
    ids: kept,
    order: queue.order.filter((i) => moved.has(i)).map((i) => moved.get(i)),
    pos: upToHere - 1,
  };
}
