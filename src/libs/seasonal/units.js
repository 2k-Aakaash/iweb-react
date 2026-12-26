// The lifecycle of everything the Seasonal Engine runs: each effect provider (the snow) and each
// experience's own module (Christmas's decorations) is a unit.
//
// One instance per unit, ever. Asking again for one that's running only gives it new config;
// asking for one that's on its way out brings it back without starting a second; dropping one
// lets it leave gracefully (its transition out) and then disposes of it. A module that fails to
// load, or throws as it starts, leaves that unit failed (and off) without touching the rest.
//
// A unit's module exports (as default, or itself) create({ id, config, services }) → instance
// (`services`: what every unit shares, such as the frame budget, from the engine):
//   activate({ duration }) → promise    comes in; resolves once it's fully there
//   update(config)                       new config while it runs
//   pause() / resume()                   the tab was hidden / is visible again
//   deactivate({ duration }) → promise  goes out; resolves once it's gone from the screen
//   dispose()                            gives back everything it holds: contexts, canvases,
//                                        listeners, observers, frames, timers, nodes
// Everything but create and dispose is optional.
//
// States: waiting (its delay before it loads) → loading → entering → active → exiting → gone;
// or failed, until it's no longer asked for (asking afresh later tries again).
//
// A unit that arrives as others leave, out and then in (a 'fade'), names them (`after`): when its
// delay is over, it loads only once they've gone, not merely once their time is up. A unit
// leaving finishes in its own last frame, which can come a little after its time (the rain
// going as the snow arrives: one frame of both, otherwise). It waits HANDOVER_MS at most, should
// one never finish.

const HANDOVER_MS = 6000;

export function createUnits({
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (t) => clearTimeout(t),
  onChange = () => {},
  warn = (...args) => console.warn(...args),
  services = {},
} = {}) {
  const units = new Map();
  let paused = false;
  let disposed = false;

  const snapshot = () => Object.fromEntries([...units].map(([id, u]) => [id, u.state]));
  const emit = () => {
    if (!disposed) onChange(snapshot());
  };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const safely = (u, what, fn) => {
    try {
      fn();
    } catch (err) {
      warn(`[seasonal] ${u.id}: ${what} failed:`, err);
    }
  };

  function release(u) {
    if (u.timer) cancel(u.timer);
    u.timer = 0;
    u.leaving = false;
    const instance = u.instance;
    u.instance = null;
    if (instance) safely(u, 'dispose', () => instance.dispose?.());
  }

  function fail(u, err) {
    warn(`[seasonal] ${u.id} couldn’t start:`, err);
    release(u);
    u.state = 'failed';
    u.error = String(err?.message || err);
    emit();
  }

  function enter(u) {
    const gen = ++u.gen;
    u.state = 'entering';
    emit();
    Promise.resolve()
      .then(() => u.instance.activate?.({ duration: u.def.enterDuration }))
      .then(() => {
        if (disposed || u.gen !== gen) return;
        u.state = 'active';
        emit();
      })
      .catch((err) => {
        if (u.gen === gen) fail(u, err);
      });
  }

  function load(u) {
    u.timer = 0;
    u.state = 'loading';
    const gen = ++u.gen;
    emit();
    Promise.resolve()
      .then(() => (disposed || u.gen !== gen ? null : u.def.load())) // dropped already: not even fetched
      .then((mod) => {
        if (disposed || u.gen !== gen) return; // dropped while it loaded: never started
        const factory = typeof mod?.default?.create === 'function' ? mod.default : mod;
        if (typeof factory?.create !== 'function') throw new Error('its module has no create()');
        u.instance = factory.create({ id: u.id, config: u.def.config, services });
        u.config = u.def.config;
        if (paused) safely(u, 'pause', () => u.instance.pause?.());
        enter(u);
      })
      .catch((err) => {
        if (u.gen === gen) fail(u, err);
      });
  }

  function exit(u) {
    u.timer = 0;
    u.leaving = false;
    const gen = ++u.gen;
    u.state = 'exiting';
    emit();
    Promise.resolve()
      .then(() => u.instance?.deactivate?.({ duration: u.def.exitDuration }))
      .catch((err) => warn(`[seasonal] ${u.id} didn’t leave cleanly:`, err))
      .then(() => {
        if (u.gen !== gen) return; // asked for again meanwhile: it's coming back instead
        release(u);
        units.delete(u.id);
        emit();
        unblock();
      });
  }

  // Whether a unit still waits for one it arrives after: on the page, and not wanted again.
  const waitsFor = (u) =>
    u.after.some((id) => {
      const other = units.get(id);
      return Boolean(other) && other !== u && !other.wanted;
    });

  // Its delay is over: it loads, unless one it arrives after is still on its way out.
  function ready(u) {
    u.timer = 0;
    if (!waitsFor(u)) {
      load(u);
      return;
    }
    u.blocked = true;
    u.timer = schedule(() => {
      u.blocked = false;
      load(u);
    }, HANDOVER_MS);
  }

  // Those waiting for others to go that may come now.
  function unblock() {
    for (const u of [...units.values()]) {
      if (!u.blocked || waitsFor(u)) continue;
      cancel(u.timer);
      u.blocked = false;
      load(u);
    }
  }

  function add(def) {
    const u = { id: def.id, def, state: 'waiting', instance: null, config: null, gen: 0, timer: 0, wanted: true, leaving: false, error: null, after: def.after || [], blocked: false };
    units.set(def.id, u);
    if (def.enterDelay > 0) {
      u.timer = schedule(() => ready(u), def.enterDelay);
      emit();
    } else {
      ready(u);
      if (u.blocked) emit();
    }
  }

  function configure(u) {
    u.config = u.def.config;
    safely(u, 'update', () => u.instance.update?.(u.def.config));
  }

  function keep(u, def) {
    u.def = def;
    if (!u.wanted) {
      u.wanted = true;
      if (u.leaving) {
        // Still waiting to leave: it simply stays.
        cancel(u.timer);
        u.timer = 0;
        u.leaving = false;
      } else if (u.state === 'exiting' && u.instance) {
        configure(u);
        enter(u); // interrupts its way out (its dispose is skipped: see exit)
        return;
      }
    }
    if (u.instance && !same(u.config, def.config)) configure(u);
  }

  function drop(u, delay) {
    u.wanted = false;
    switch (u.state) {
      case 'waiting':
        cancel(u.timer);
        units.delete(u.id);
        emit();
        return;
      case 'loading':
        u.gen += 1; // when its module arrives, it's ignored
        units.delete(u.id);
        emit();
        return;
      case 'failed':
        units.delete(u.id);
        emit();
        return;
      case 'entering':
      case 'active':
        if (delay > 0) {
          u.leaving = true;
          u.timer = schedule(() => exit(u), delay);
        } else exit(u);
        return;
      default: // exiting: already on its way
    }
  }

  return {
    /**
     * What should be running: [{ id, load, config, enterDelay, enterDuration, exitDuration,
     * after? }] (`after`: the ids of units it arrives after, once they've gone). Anything
     * running that isn't listed leaves, after `exitDelay(id)` ms.
     */
    set(demand, { exitDelay = () => 0 } = {}) {
      if (disposed) return;
      const wanted = new Set(demand.map((d) => d.id));
      for (const u of [...units.values()]) if (u.wanted && !wanted.has(u.id)) drop(u, exitDelay(u.id));
      for (const def of demand) {
        const u = units.get(def.id);
        if (u) keep(u, def);
        else add(def);
      }
      unblock(); // one waited for may be wanted again, or gone without ever showing
    },
    /** Whether `id` is wanted (running, or on its way in). */
    has: (id) => Boolean(units.get(id)?.wanted),
    state: (id) => units.get(id)?.state ?? null,
    error: (id) => units.get(id)?.error ?? null,
    instance: (id) => units.get(id)?.instance ?? null,
    snapshot,
    pause() {
      if (paused) return;
      paused = true;
      for (const u of units.values()) if (u.instance) safely(u, 'pause', () => u.instance.pause?.());
    },
    resume() {
      if (!paused) return;
      paused = false;
      for (const u of units.values()) if (u.instance) safely(u, 'resume', () => u.instance.resume?.());
    },
    /** Stops everything at once (the page is going away, or the engine is stopped). */
    dispose() {
      disposed = true;
      for (const u of units.values()) {
        u.gen += 1;
        release(u);
      }
      units.clear();
    },
  };
}
