// Plays one track at a time, from a file or a stream: loading, fades, pausing, recovering, and
// letting go of the last one. The sounds themselves are Howler's (Music.jsx passes createSound),
// so this adds no audio engine; it makes sure only the latest request can play or report.
//
// A sound's own volume is only for its fades (0 to 1). The volume the user sets is Howler's
// master volume, so it applies once.
//
// Files are decoded whole, in Web Audio. Streams use Howler's HTML5 mode, where the browser
// fetches what it needs as it plays. A stream can fail or stall on the way, so it's watched, and
// opened again once, from where it was, before giving up.

const FADE_IN_MS = 600;
const FADE_OUT_MS = 300;
const WATCH_MS = 1000;
const LOAD_TIMEOUT_S = 25;
const STALL_TIMEOUT_S = 30; // seeking on a slow connection can take a while
const OFFLINE_TIMEOUT_S = 5;
const HEALTHY_S = 10; // a stream that has played this long has earned another try

/** A local track's file, or null. */
export function openFile(track) {
  if (!track.file) return null;
  const url = URL.createObjectURL(track.file);
  return { url, format: track.file.name.split('.').pop().toLowerCase(), close: () => URL.revokeObjectURL(url) };
}

/**
 * @param createSound  (howlOptions) => Howl
 * @param openSource   (track, { signal, retry }) => { url, format, stream?, close? } or null, or
 *                     a promise of one. May reject with an error whose `reason` says why.
 * @param loadedOf     (sound) => how much of a stream has loaded, in seconds: a slow one that is
 *                     still arriving isn't given up on
 *
 * Handlers (setHandlers; the latest ones are always used):
 *   onStart(track, startAt)          a track was let in, and is loading
 *   onLoad(duration)
 *   onWaiting(waiting)               a stream is loading, or has run dry
 *   onPlaying() / onPaused(position) what the Play button should show
 *   onEnd()
 *   onError({ track, reason, auto }) reason: 'missing' | 'load' | 'blocked' | 'timeout', or
 *                                    openSource's own
 */
export function createTrackPlayer({ createSound, openSource = openFile, loadedOf = () => 0, isOnline = () => globalThis.navigator?.onLine !== false }) {
  let handlers = {};
  let request = 0; // the latest play(); anything older is ignored
  let preparing = false; // a play() is waiting for prepare()
  let opening = null; // AbortController while a source is being opened
  let current = null; // { track, auto, startAt, retried }
  let source = null;
  let sound = null;
  let status = 'idle'; // 'idle' | 'loading' | 'playing' | 'pausing' | 'paused' | 'ended'
  let shownPlaying = false;
  let shownWaiting = false;
  let pauseTimer = null;
  let watchTimer = null;

  const tell = (name, ...args) => handlers[name]?.(...args);

  function show(playing) {
    if (playing === shownPlaying) return;
    shownPlaying = playing;
    if (playing) tell('onPlaying');
    else tell('onPaused', position());
  }

  function showWaiting(waiting) {
    if (waiting === shownWaiting) return;
    shownWaiting = waiting;
    tell('onWaiting', waiting);
  }

  function drop() {
    clearTimeout(pauseTimer);
    clearInterval(watchTimer);
    opening?.abort();
    opening = null;
    const old = sound;
    sound = null;
    status = 'idle';
    old?.unload();
    source?.close?.();
    source = null;
  }

  function position() {
    const at = sound && status !== 'loading' ? sound.seek() : 0;
    return typeof at === 'number' && Number.isFinite(at) ? at : 0;
  }

  function fail(reason) {
    drop();
    showWaiting(false);
    show(false);
    tell('onError', { track: current.track, reason, auto: current.auto });
  }

  /** The stream broke. Opened again from here, unless that was just tried. */
  function streamFailed(reason) {
    if (status === 'paused' || status === 'pausing') {
      // Nobody is waiting for it: Play opens it again, from the position on show.
      drop();
      return;
    }
    if (current.retried) {
      fail(reason);
      return;
    }
    current.retried = true;
    current.startAt = position() || current.startAt;
    open(true);
  }

  // Once a second: is a stream moving, or at least arriving?
  function watch() {
    let still = 0;
    let last = -1;
    let loaded = 0;
    let moved = 0;
    clearInterval(watchTimer);
    watchTimer = setInterval(() => {
      if (status !== 'loading' && status !== 'playing') {
        still = 0;
        return;
      }
      const at = status === 'loading' ? -1 : position();
      const arrived = loadedOf(sound);
      if (status === 'playing') showWaiting(at === last);
      still = at === last && arrived === loaded ? still + 1 : 0;
      if (status === 'playing' && at !== last) moved += 1;
      if (moved >= HEALTHY_S) current.retried = false;
      last = at;
      loaded = arrived;
      const limit = status === 'loading' ? LOAD_TIMEOUT_S : STALL_TIMEOUT_S;
      if (still >= (isOnline() ? limit : OFFLINE_TIMEOUT_S)) streamFailed('timeout');
    }, WATCH_MS);
  }

  /** Opens the current track's source and starts it. */
  async function open(retry = false) {
    drop();
    status = 'loading';
    const mine = request;
    const controller = new AbortController();
    opening = controller;
    if (current.track.source) showWaiting(true);
    let opened;
    try {
      opened = await openSource(current.track, { signal: controller.signal, retry });
    } catch (error) {
      if (controller.signal.aborted || mine !== request) return 'superseded';
      fail(error?.reason ?? 'load');
      return 'failed';
    }
    if (controller.signal.aborted || mine !== request) {
      opened?.close?.();
      return 'superseded';
    }
    opening = null;
    if (!opened) {
      fail('missing');
      return 'failed';
    }
    source = opened;
    start();
    return 'started';
  }

  function start() {
    // Howler reports later (setTimeout), so a replaced sound can still call back: ignored.
    const ifCurrent = (fn) => (...args) => {
      if (sound === mySound) fn(...args);
    };
    const { stream = false } = source;
    const mySound = createSound({
      src: [source.url],
      format: [source.format],
      html5: stream,
      volume: 0,
      onload: ifCurrent(() => tell('onLoad', mySound.duration())),
      onplay: ifCurrent(() => {
        if (status === 'pausing' || status === 'ended') return;
        status = 'playing';
        mySound.fade(mySound.volume(), 1, FADE_IN_MS);
        showWaiting(false);
        show(true);
      }),
      onend: ifCurrent(() => {
        const wasPausing = status === 'pausing';
        clearTimeout(pauseTimer);
        // Paused in its last moments, or another song is about to start: nothing follows it.
        status = wasPausing || preparing ? 'paused' : 'ended';
        showWaiting(false);
        if (status === 'ended') tell('onEnd');
        else show(false);
      }),
      onloaderror: ifCurrent(() => {
        if (stream) streamFailed('load');
        else fail('load');
      }),
      onplayerror: ifCurrent(() => {
        status = 'paused'; // still loaded: Play tries again
        showWaiting(false);
        show(false);
        tell('onError', { track: current.track, reason: 'blocked', auto: current.auto });
      }),
    });
    sound = mySound;
    if (stream) watch();
    if (current.startAt > 0) mySound.seek(current.startAt); // Howler holds this, then play, until it has loaded
    mySound.play();
  }

  /**
   * Plays `track` from `startAt` seconds, replacing whatever plays. `prepare` (async) may refuse
   * by resolving false; what was playing carries on until it has answered.
   * Resolves 'started', 'superseded' (a later request won), 'refused' or 'failed'.
   */
  async function play(track, { startAt = 0, prepare, auto = false } = {}) {
    request += 1;
    const mine = request;
    if (prepare) {
      preparing = true;
      const ready = await Promise.resolve().then(prepare).catch(() => false);
      if (mine !== request) return 'superseded';
      preparing = false;
      if (!ready) {
        if (status === 'ended') release(); // the song before it is over: nothing plays now
        return 'refused';
      }
    }
    preparing = false;
    drop();
    current = { track, auto, startAt, retried: false };
    tell('onStart', track, startAt);
    if (!track.source) showWaiting(false);
    return open();
  }

  function pause() {
    status = 'pausing';
    showWaiting(false);
    show(false);
    sound.fade(sound.volume(), 0, FADE_OUT_MS);
    pauseTimer = setTimeout(() => {
      status = 'paused';
      sound.pause();
    }, FADE_OUT_MS);
  }

  function resume() {
    if (status === 'pausing') {
      // Changed their mind during the fade: it never stopped, so bring it back up.
      clearTimeout(pauseTimer);
      status = 'playing';
      sound.fade(sound.volume(), 1, FADE_OUT_MS);
      show(true);
    } else {
      sound.play();
    }
  }

  /** The Play / Pause button. Returns 'idle' when nothing is loaded, for the caller to start. */
  function toggle() {
    if (status === 'idle') return 'idle';
    if (status === 'loading') {
      // Showing Pause between two songs, or that a stream is loading: stop here. Showing Play
      // (a file): it's already on its way.
      if (shownPlaying || shownWaiting) release();
      return 'loading';
    }
    if (status === 'playing') pause();
    else resume();
    return status;
  }

  /** Moves to `seconds`; false when nothing is loaded to move in. */
  function seek(seconds) {
    if (!sound || status === 'loading') return false;
    sound.seek(seconds);
    return true;
  }

  /** Stops, lets go of the sound, and cancels any request on its way. */
  function release() {
    request += 1;
    preparing = false;
    drop();
    showWaiting(false);
    show(false);
  }

  return {
    play,
    toggle,
    seek,
    release,
    position,
    duration: () => (sound && status !== 'loading' ? sound.duration() : 0),
    status: () => status,
    setHandlers: (next) => {
      handlers = next;
    },
  };
}
