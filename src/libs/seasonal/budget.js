// The frame budget the seasonal effects share. Each effect that draws in frames takes a seat
// (join) and reports how its frames keep up; the budget decides its quality level:
//
//   a fixed quality   (Settings → Seasons → Quality: Low, Balanced, High or Ultra) holds every
//                     seat there, whatever the frames do
//   Automatic         each seat starts where its effect says suits the device, and follows its
//                     frames: when they run long, quality steps down; when there's room for a
//                     long while, it steps back up, never past the effect's own ceiling
//
// When frames run long and more than one effect is running, it's the one that costs the most
// (its measured frame work per second: frames.js, ownerCost) that steps down first, so one
// expensive effect can't keep the others starved. Every change is logged to the console and
// kept (state().changes), so it's never silent. With one effect it behaves exactly as the
// snow's own performance manager did (libs/winter/quality.js), down to the frame.
//
// Each effect declares what it needs when it's registered (registry.js): its frame rate at each
// level and how high Automatic may take it.

export const LEVELS = ['low', 'balanced', 'high', 'ultra'];
const DEFAULT_FPS = Object.freeze({ low: 24, balanced: 30, high: 30, ultra: 60 });
const KEEP = 20; // changes kept for state()

/**
 * `requirements(owner)`: { frameRates, autoCeiling } for an effect (its registration).
 * `cost(owner)`: its frame work, ms per second. `log`: where changes are reported.
 */
export function createBudget({ requirements = () => null, cost = () => 0, log = (msg) => console.info(msg), now = () => Date.now() } = {}) {
  const seats = new Map();
  const changes = [];
  const listeners = new Set();
  const emit = () => {
    for (const fn of [...listeners]) fn();
  };

  // Of the seats Automatic may lower, the one costing the most, when `self`'s frames run long.
  // Another seat is only lowered for what it's measured to cost: one that isn't drawing (paused,
  // or idle for a while: frames.js) costs nothing, and is left as it is.
  function costliest(self) {
    let best = null;
    for (const s of seats.values()) {
      if (!s.auto || LEVELS.indexOf(s.profile) <= 0) continue;
      const c = cost(s.owner);
      if (s !== self && !(c > 0)) continue;
      if (!best || c > best.c || (c === best.c && LEVELS.indexOf(s.profile) > LEVELS.indexOf(best.s.profile))) best = { s, c };
    }
    return best?.s ?? null;
  }

  function join(owner, { profile = 'high', auto = true } = {}) {
    if (seats.has(owner)) throw new Error(`“${owner}” already has a seat in the frame budget.`);
    const req = requirements(owner) || {};
    const fps = { ...DEFAULT_FPS, ...req.frameRates };
    const ceiling = LEVELS.includes(req.autoCeiling) ? req.autoCeiling : 'high';
    let current = LEVELS.includes(profile) ? profile : 'high';
    let slow = 0;
    let fast = 0;
    let avg = 0;
    let cooldown = 0;
    let left = false;

    const seat = {
      owner,
      get profile() {
        return current;
      },
      get average() {
        return avg;
      },
      get auto() {
        return auto;
      },
      get ceiling() {
        return ceiling;
      },
      /** Sets the level (a chosen quality, or the budget's decision). */
      set(next, reason = 'chosen') {
        if (!LEVELS.includes(next)) return;
        const from = current;
        current = next;
        slow = 0;
        fast = 0;
        cooldown = 60;
        if (from !== next && !left) {
          changes.push({ owner, from, to: next, reason, at: now() });
          if (changes.length > KEEP) changes.shift();
          if (reason !== 'chosen') log(`[seasonal] ${owner}: quality ${from} → ${next} (${reason})`);
          emit();
        }
      },
      /** Automatic adapts the level to how the frames keep up; a chosen quality stays put. */
      setAuto(on) {
        auto = Boolean(on);
        avg = 0;
        slow = 0;
        fast = 0;
        emit();
      },
      /**
       * Takes the time between two of the effect's drawn frames. Returns 'down' or 'up' when its
       * own level changed, else null (another seat may have stepped down instead).
       */
      sample(ms) {
        if (!auto || !(ms > 0) || ms > 1000) return null; // a hidden tab's gap isn't a slow frame
        const budget = 1000 / fps[current];
        avg = avg ? avg * 0.9 + ms * 0.1 : ms;
        if (cooldown > 0) {
          cooldown -= 1;
          return null;
        }
        // Frames well past their budget for ~2 s: step down (whoever costs the most).
        if (avg > budget * 1.6) slow += 1;
        else slow = Math.max(0, slow - 1);
        // Frames right on budget for ~20 s: step up (to the ceiling Automatic may reach).
        if (avg < budget * 1.15) fast += 1;
        else fast = 0;
        const i = LEVELS.indexOf(current);
        if (slow > fps[current] * 2) {
          const target = costliest(seat);
          if (target === seat) {
            seat.set(LEVELS[i - 1], 'frames ran long');
            return 'down';
          }
          if (target) {
            target.set(LEVELS[LEVELS.indexOf(target.profile) - 1], `${owner}’s frames ran long, and it costs the most`);
            slow = 0;
            cooldown = 60;
            return null;
          }
        }
        if (fast > fps[current] * 20 && i < LEVELS.indexOf(ceiling)) {
          seat.set(LEVELS[i + 1], 'room to spare');
          return 'up';
        }
        return null;
      },
      /** Gives the seat back (the effect has stopped). */
      leave() {
        if (left) return;
        left = true;
        seats.delete(owner);
        emit();
      },
    };
    seats.set(owner, seat);
    emit();
    return seat;
  }

  return {
    join,
    /** { seats: [{ owner, level, auto, ceiling, cost }], changes: [{ owner, from, to, reason, at }] } */
    state: () => ({
      seats: [...seats.values()].map((s) => ({ owner: s.owner, level: s.profile, auto: s.auto, ceiling: s.ceiling, cost: Math.round(cost(s.owner) * 10) / 10 })),
      changes: [...changes],
    }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
