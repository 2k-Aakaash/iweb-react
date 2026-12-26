// The Seasonal Engine: decides which experiences are on and runs what they need.
//
//   calendar   today, from the user's own calendar (calendar.js); looked at again just after
//              midnight, when the tab is shown, and when a setting changes (clock.js)
//   resolver   which experiences that makes, and what they come to together (resolver.js)
//   units      starts, updates, pauses and stops the effects and decorations that asks for,
//              one instance each, with their transitions in and out (units.js)
//
// It never names an experience or an effect: everything comes from the registries, so the
// next season is a registration, not a change here. It draws nothing itself either: effects
// draw (the snow is libs/winter), and the engine only says when, and with what settings.
//
// It owns the page's one seasonal hook, html[data-season]: the ids of the experiences on the
// page, space-separated ("winter-wonderland christmas"; match one with [data-season~="…"]). It's
// there while the engine runs and an experience is shown or still leaving, and it goes when the
// last one has gone, when one's decorations fail, and when the engine stops.
//
// Before start() it only evaluates (cheap, synchronous: a few date comparisons), so the
// homepage's controls know what's on from the first frame; nothing loads, no timer runs and no
// listener is attached until start(), which iWeb calls once the desktop is idle.

import { DEFAULT_TRANSITIONS, optionValues } from './schema.js';
import { dayIn, dayNumber, localDate, sameDate, toISO } from './calendar.js';
import { candidates, nextExperience, resolveExperiences } from './resolver.js';
import { detectRegion, getRegion, kindName, seasonAfter, seasonOn } from './regions.js';
import { createUnits } from './units.js';
import { watchDay } from './clock.js';

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const own = (prefs, id) => (isObject(prefs.experiences?.[id]) ? prefs.experiences[id] : {});
// A transition of type 'none' is instant: no duration, no delay.
const instant = (side) => side?.type === 'none';
const MODULE = 'experience:';

/**
 * The region's season on `date`, for Settings: { id, name, kind, kindName, until, next }. `name`
 * is the region's own (Post-monsoon), `kindName` the kind of season it is (Autumn), or null for a
 * season of no kind; `next`: the season after it, { id, name, kind, start }.
 */
function seasonState(regionId, date) {
  const season = seasonOn(regionId, date);
  if (!season) return null;
  const next = seasonAfter(regionId, date);
  return {
    id: season.id,
    name: season.name,
    kind: season.kind,
    kindName: kindName(season.kind),
    until: toISO(season.end),
    next: next && { id: next.id, name: next.name, kind: next.kind, start: toISO(next.start) },
  };
}

/**
 * What the homepage needs to know about a shown experience, from its data and today's date:
 *   day        today's named day within its occurrence ({ name, greeting }), or null
 *   countdown  { to, days }: the days until its countdown day, while the calendar has it on and
 *              that day is still to come (counted between full dates, so across the new year)
 *   island     { title, icon }, if it has anything to say on the Dynamic Island
 */
function summary(entry, date) {
  if (!entry) return null;
  const { config, occurrence: occ } = entry;
  const named = occ ? config.days.find((d) => sameDate(dayIn(d.at, occ), date)) : null;
  const target = entry.source === 'calendar' && occ && config.island?.countdown ? dayIn(config.island.countdown, occ) : null;
  const left = target ? dayNumber(target) - dayNumber(date) : 0;
  return {
    id: entry.id,
    name: config.name,
    category: config.category,
    role: entry.role,
    source: entry.source,
    level: Math.round(entry.level * 1000) / 1000,
    start: occ ? toISO(occ.start) : null,
    end: occ ? toISO(occ.end) : null,
    main: occ?.main ? toISO(occ.main) : null,
    key: occ?.key ?? null,
    day: named ? { name: named.name ?? null, greeting: named.greeting ?? null } : null,
    countdown: left > 0 ? { to: toISO(target), days: left } : null,
    island: config.island ? { title: config.island.title, icon: config.island.icon } : null,
  };
}

/**
 * `prefs`: { get(), subscribe(fn), set(patch), setOn(id, on) } — the user's choices
 *          ({ mode, manual, region, animations, interactions, soundscapes, quality,
 *          experiences, snoozed }); setOn switches an experience the user turns on by hand.
 * `signals`: () => { country, latitude, longitude, from } for the automatic region.
 * `services`: what every unit is given beside its config (the shared frame budget).
 */
export function createSeasonalEngine({
  registry,
  effects,
  prefs,
  signals = () => ({}),
  services = {},
  now = () => new Date(),
  timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (t) => clearTimeout(t) },
  doc = typeof document === 'undefined' ? null : document,
  warn = (...args) => console.warn(...args),
}) {
  let started = false;
  let preview = null;
  let current = null;
  let state = null;
  let reducedMotion = false; // the system's Reduce Motion, followed while the engine runs
  let lastDemand = new Map(); // what was asked for last, by unit id (for how long each takes to leave)
  const listeners = new Set();
  const stops = [];
  const units = createUnits({ schedule: timers.set, cancel: timers.clear, warn, services, onChange: () => publish() });

  // The region: the user's choice, else what Automatic finds. What Automatic would find is
  // worked out either way (`detected`), so Settings can show it beside a choice.
  function regionFor(p) {
    let s = {};
    try {
      s = signals() || {};
    } catch (err) {
      warn('[seasonal] Couldn’t read the region:', err);
    }
    const found = detectRegion(s);
    const detected = { id: found || 'north', from: found ? s.from || null : null };
    if (p.region !== 'auto' && getRegion(p.region)) return { id: p.region, auto: false, from: null, detected };
    return { id: detected.id, auto: true, from: detected.from, detected };
  }

  // Whether anything may move: the user's Animations setting, and the system's Reduce Motion.
  const motion = (p) => Boolean(p.animations) && !reducedMotion;

  // What should run for a resolution: each shown experience's module, then each effect
  // provider the composed effects need.
  function demandFor(res, p, date) {
    const t = res.composed.transitions || DEFAULT_TRANSITIONS;
    const demand = [];
    let modulesArriving = false;
    for (const e of res.shown) {
      const load = registry.loader(e.id);
      if (!load) continue;
      const id = `${MODULE}${e.id}`;
      if (!units.has(id)) modulesArriving = true;
      const { enter, exit } = e.config.transitions;
      demand.push({
        id,
        load,
        enterDelay: 0,
        enterDuration: instant(enter) ? 0 : enter.duration,
        exitDuration: instant(exit) ? 0 : exit.duration,
        config: {
          experience: e.id,
          level: e.level,
          today: toISO(date),
          occurrence: e.occurrence?.key ?? null,
          visual: res.composed.visual,
          settings: optionValues(e.config, own(p, e.id)),
          animations: motion(p),
        },
      });
    }
    for (const { provider, effects: ids } of effects.plan(res.composed.effects).providers) {
      const id = `effect:${provider.id}`;
      const context = {
        effects: ids,
        interactions: p.interactions ? res.composed.interactions.filter((x) => provider.interactions.includes(x)) : [],
        visual: res.composed.visual,
        level: res.composed.level,
        quality: p.quality,
        animations: motion(p),
        settings: provider.settings?.get() ?? null,
      };
      demand.push({
        id,
        load: provider.load,
        // Decorations first: an effect arriving with them waits a moment.
        enterDelay: !units.has(id) && modulesArriving && !instant(t.enter) ? t.enter.effectsDelay : 0,
        enterDuration: instant(t.enter) ? 0 : t.enter.effectsDuration ?? 4000,
        exitDuration: instant(t.exit) ? 0 : t.exit.effectsDuration ?? 2400,
        config: provider.configure ? provider.configure(context) : context,
      });
    }
    return demand;
  }

  function evaluate(reason = 'evaluate') {
    const p = prefs.get();
    const date = localDate(now());
    const region = regionFor(p);
    const res = resolveExperiences({ registry, date, prefs: p, region: region.id, preview });
    current = { p, date, region, res };
    if (started) {
      const demand = demandFor(res, p, date);
      const ids = new Set(demand.map((d) => d.id));
      const leaving = Object.keys(units.snapshot()).filter((id) => units.has(id) && !ids.has(id));
      const effectsLeaving = leaving.some((id) => id.startsWith('effect:'));
      // Out: an experience's decorations stay until its effects have faded.
      const exitDelay = (id) => {
        if (!id.startsWith(MODULE) || !effectsLeaving) return 0;
        const exit = registry.get(id.slice(MODULE.length))?.transitions.exit;
        return !exit || instant(exit) ? 0 : exit.decorationsDelay ?? 0;
      };
      // In, while something else leaves: with 'fade' (the default), what arrives waits until
      // what's leaving has gone, out and then in: for as long as that takes, and then until it
      // has gone (units.js), including anything still on its way out from a change before.
      // With 'crossfade', the two overlap.
      const enter = (res.composed.transitions || DEFAULT_TRANSITIONS).enter;
      const goingOut = Object.keys(units.snapshot()).filter((id) => !ids.has(id));
      if (enter.type === 'fade' && goingOut.length) {
        const wait = leaving.length ? Math.max(...leaving.map((id) => exitDelay(id) + (lastDemand.get(id)?.exitDuration ?? 0))) : 0;
        for (const d of demand) {
          if (units.has(d.id)) continue;
          d.enterDelay += wait;
          d.after = goingOut;
        }
      }
      lastDemand = new Map(demand.map((d) => [d.id, d]));
      units.set(demand, { exitDelay });
    }
    publish(reason);
    return res;
  }

  // The experiences on the page: those shown (unless their decorations failed), then those
  // whose decorations are still on their way out.
  function onPage() {
    if (!started || !current) return [];
    const snap = units.snapshot();
    const ids = [];
    for (const e of current.res.shown) {
      if (registry.loader(e.id) && snap[`${MODULE}${e.id}`] === 'failed') continue;
      ids.push(e.id);
    }
    for (const [uid, s] of Object.entries(snap)) {
      if (!uid.startsWith(MODULE) || units.has(uid) || s === 'failed') continue;
      const id = uid.slice(MODULE.length);
      if (!ids.includes(id)) ids.push(id);
    }
    return ids;
  }

  function markPage() {
    const root = doc?.documentElement;
    if (!root?.dataset) return;
    const value = onPage().join(' ');
    if (value) {
      if (root.dataset.season !== value) root.dataset.season = value;
    } else if (root.dataset.season !== undefined) delete root.dataset.season;
  }

  function publish() {
    if (!current) return;
    markPage();
    const { p, date, region, res } = current;
    const next = nextExperience({ registry, date, prefs: p, region: region.id });
    const base = summary(res.base, date);
    const occasion = summary(res.occasion, date);
    const nextState = {
      started,
      today: toISO(date),
      mode: res.mode,
      choice: p.mode,
      manual: p.manual,
      preview,
      region: {
        id: region.id,
        name: getRegion(region.id)?.name ?? region.id,
        auto: region.auto,
        from: region.from,
        detected: { id: region.detected.id, name: getRegion(region.detected.id)?.name ?? region.detected.id, from: region.detected.from },
      },
      season: seasonState(region.id, date),
      base,
      occasion,
      shown: res.shown.map((e) => e.id),
      // On today too, but not shown: a second holiday, or a season under snow the user chose.
      overlapping: res.overlapping.map((id) => ({ id, name: registry.get(id)?.name ?? id, role: registry.get(id)?.role ?? null })),
      // Today's greeting: the occasion's, or the base's.
      greeting: occasion?.day?.greeting || base?.day?.greeting || null,
      effects: res.composed.effects,
      interactions: res.composed.interactions,
      visual: res.composed.visual,
      soundscape: res.composed.soundscape,
      level: res.composed.level,
      motion: motion(p),
      next: next && { id: next.id, name: next.name, start: toISO(next.start) },
      units: units.snapshot(),
    };
    if (state && JSON.stringify(state) === JSON.stringify(nextState)) return;
    state = nextState;
    for (const fn of [...listeners]) fn();
  }

  // Each experience that's on today by the calendar or by the user's switch (ignoring the mode
  // and anything turned off for now): what dismiss and restore work from.
  const liveToday = () => candidates({ registry, date: current.date, prefs: { ...current.p, mode: 'auto', snoozed: {} }, region: current.region.id });

  const engine = {
    /** Starts following the calendar and runs what's on. Idempotent. */
    start() {
      if (started) return;
      started = true;
      stops.push(watchDay({ onCheck: (reason) => evaluate(reason), now, setTimer: timers.set, clearTimer: timers.clear, doc }));
      stops.push(prefs.subscribe(() => evaluate('prefs')));
      // Effects' own settings (the snow's): their config follows them while they run.
      for (const provider of effects.list()) if (provider.settings) stops.push(provider.settings.subscribe(() => evaluate('settings')));
      if (doc) {
        const onVisibility = () => (doc.visibilityState === 'hidden' ? units.pause() : units.resume());
        doc.addEventListener('visibilitychange', onVisibility);
        stops.push(() => doc.removeEventListener('visibilitychange', onVisibility));
      }
      let mq = null;
      try {
        mq = doc?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)') ?? null;
      } catch {
        mq = null;
      }
      if (mq) {
        reducedMotion = Boolean(mq.matches);
        const onMotion = () => {
          reducedMotion = Boolean(mq.matches);
          evaluate('motion');
        };
        mq.addEventListener?.('change', onMotion);
        stops.push(() => mq.removeEventListener?.('change', onMotion));
      }
      evaluate('start');
    },
    /** Stops everything it runs and every timer and listener it holds. */
    stop() {
      if (!started) return;
      started = false;
      for (const fn of stops.splice(0)) fn();
      units.dispose();
      lastDemand = new Map();
      reducedMotion = false;
      evaluate('stop');
    },
    evaluate,
    getState: () => state,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    /** Shows `id` for this session only, whatever the mode or the date. */
    preview(id) {
      if (!registry.get(id)) return false;
      preview = id;
      evaluate('preview');
      return true;
    },
    endPreview() {
      if (!preview) return;
      preview = null;
      evaluate('preview');
    },
    /**
     * Turns off what's on screen now, the way Control Center's switch does. A preview just
     * ends. Otherwise Manual goes back to Automatic; each calendar experience on today is turned
     * off until its next occurrence (this year's Christmas, not next year's); and anything the
     * user switched on is switched off.
     */
    dismiss() {
      if (!current) evaluate();
      if (preview) {
        preview = null;
        return evaluate('dismiss');
      }
      const live = liveToday();
      const snoozed = { ...current.p.snoozed };
      for (const e of live) if (e.source === 'calendar') snoozed[e.id] = e.occurrence.key;
      for (const e of live) if (e.source === 'user') prefs.setOn(e.id, false);
      prefs.set({ mode: current.p.mode === 'manual' ? 'auto' : current.p.mode, snoozed });
      return evaluate('dismiss');
    },
    /**
     * Turns seasonal experiences back on: Off becomes Automatic, today's turned-off occurrences
     * come back, and if the calendar has nothing on today, `fallback` (an experience the user
     * switches on by hand) is switched on.
     */
    restore(fallback = null) {
      if (!current) evaluate();
      const live = new Set(liveToday().filter((e) => e.source === 'calendar').map((e) => e.id));
      const snoozed = Object.fromEntries(Object.entries(current.p.snoozed || {}).filter(([id]) => !live.has(id)));
      const mode = current.p.mode === 'off' ? 'auto' : current.p.mode;
      prefs.set({ mode, snoozed });
      if (mode === 'auto' && !live.size && fallback && registry.get(fallback)?.schedule.type === 'manual') prefs.setOn(fallback, true);
      return evaluate('restore');
    },
    /**
     * What turning seasonal experiences back on would bring (restore's answer, without doing
     * it): the experiences the calendar has on today, or else `fallback`. For the words on a
     * switch ("Turn on Christmas").
     */
    wouldRestore(fallback = null) {
      if (!current) evaluate();
      const live = liveToday().filter((e) => e.source === 'calendar').map((e) => e.id);
      if (live.length) return live;
      return fallback && registry.get(fallback) ? [fallback] : [];
    },
    /** A running unit's instance ('effect:snow', 'experience:christmas'), or null. */
    instance: (id) => units.instance(id),
    unitError: (id) => units.error(id),
  };
  return engine;
}
