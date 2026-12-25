// What a seasonal experience is: its definition, checked once when it's registered and given
// its defaults, so the rest of the engine never meets a malformed one.
//
// An experience is data. What it needs to run (an effect, a decoration) is named by id and
// found in a registry when it's needed; its only code is the optional module loader handed to
// the registry beside it. Anything that isn't plain data (a function, a class instance, a
// cycle) in its fields is refused, and so is a field the engine doesn't know: a seasonal
// definition can never smuggle code in (the same rule as the Theme Store's data-only themes),
// and never promises something nothing reads.

import { checkDayRef, checkPhases, checkSchedule, dayIn, hasMain, isLeapYear, sampleOccurrences, usesMain, within } from './calendar.js';
import { getRegion, listRegions } from './regions.js';

/**
 * Categories, with the role an experience of that kind plays and its default priority.
 *   base      the underlying environment (a season, or snow the user asked for)
 *   occasion  adds to it or overrides parts of it (a holiday)
 * The homepage itself, with nothing on, is priority 0.
 */
export const CATEGORIES = Object.freeze({
  holiday: Object.freeze({ role: 'occasion', priority: 100, label: 'Major holiday' }),
  occasion: Object.freeze({ role: 'occasion', priority: 80, label: 'Special occasion' }),
  regional: Object.freeze({ role: 'base', priority: 60, label: 'Regional season' }),
  season: Object.freeze({ role: 'base', priority: 40, label: 'Season' }),
  ambient: Object.freeze({ role: 'base', priority: 20, label: 'Chosen by you' }),
});
export const HOMEPAGE_PRIORITY = 0;

// How an experience comes and goes while another leaves or arrives:
//   fade       what arrives waits until what's leaving has gone (out, then in)
//   crossfade  the two overlap
//   none       instantly: no durations, no delays
export const TRANSITION_TYPES = ['fade', 'crossfade', 'none'];
export const DEFAULT_TRANSITIONS = Object.freeze({
  // In: decorations first (over `duration`), then the effects, `effectsDelay` later, building
  // up over `effectsDuration` (the snow starts gently and thickens).
  enter: Object.freeze({ type: 'fade', duration: 1200, effectsDelay: 600, effectsDuration: 4000 }),
  // Out: the effects die away first (over `effectsDuration`); decorations follow,
  // `decorationsDelay` later, over `duration`.
  exit: Object.freeze({ type: 'fade', duration: 1600, decorationsDelay: 1800, effectsDuration: 2400 }),
});

// The glyphs iWeb can draw for an experience (its Dynamic Island art, its Control Center
// icon): components/seasonal/seasonalIcons.jsx draws each one (a test keeps the two in step).
export const ICONS = ['snowflake'];

// Every field an experience may have; anything else is refused.
export const FIELDS = [
  'id', 'name', 'description', 'category', 'role', 'enabled', 'schedule', 'phases', 'regions', 'priority',
  'effects', 'effectsMode', 'interactions', 'visual', 'soundscape', 'transitions', 'days', 'island', 'options',
];

const ID = /^[a-z][a-z0-9-]{1,40}$/;
const OPTION_ID = /^[a-z][a-zA-Z0-9]{1,30}$/;
const RESERVED_OPTIONS = ['enabled', 'on']; // the experience's own switches (prefs.js)

export class ExperienceConfigError extends Error {
  constructor(id, errors) {
    super(`Seasonal experience “${id ?? '?'}” isn’t valid: ${errors.join('; ')}`);
    this.name = 'ExperienceConfigError';
    this.id = id;
    this.errors = errors;
  }
}

/** Plain data only: strings, finite numbers, booleans, null, arrays and plain objects. */
export function isPlainData(v, depth = 0) {
  if (depth > 8) return false;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every((x) => isPlainData(x, depth + 1));
  if (typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) return Object.values(v).every((x) => isPlainData(x, depth + 1));
  return false;
}

const isObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const text = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;

function checkIds(list, label) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || !list.every((x) => typeof x === 'string' && ID.test(x))) return [`${label} must be a list of ids (lower-case letters, digits, hyphens)`];
  return new Set(list).size === list.length ? [] : [`${label} lists an id twice`];
}

function checkTransitions(t) {
  if (t === undefined) return [];
  if (!isObject(t)) return ['transitions must be { enter, exit }'];
  const errors = [];
  for (const side of ['enter', 'exit']) {
    const s = t[side];
    if (s === undefined) continue;
    if (!isObject(s)) {
      errors.push(`transitions.${side} must be an object`);
      continue;
    }
    if (s.type !== undefined && !TRANSITION_TYPES.includes(s.type)) errors.push(`transitions.${side}.type must be one of ${TRANSITION_TYPES.join(', ')}`);
    for (const k of ['duration', 'effectsDelay', 'decorationsDelay', 'effectsDuration']) {
      if (s[k] !== undefined && !(typeof s[k] === 'number' && s[k] >= 0 && s[k] <= 10000)) errors.push(`transitions.${side}.${k} must be 0–10000 ms`);
    }
  }
  return errors;
}

// Occurrences to check a day reference against (calendar.js sampleOccurrences): an annual
// schedule's in three years (one of them with a 29 February), a one-off's own, a movable date's
// in the years its rule can find. A season's are each region's (that the experience is for)
// that has the season, since its dates depend on the region.
function samplesFor(schedule, regions) {
  if (schedule?.type !== 'season') return sampleOccurrences(schedule);
  const ids = !regions || regions.includes('all') ? listRegions().map((r) => r.id) : regions;
  return ids.flatMap((id) => {
    const s = getRegion(id)?.seasons.find((x) => x.id === schedule.season);
    return s ? sampleOccurrences(s.schedule) : [];
  });
}

// '02-29' is absent in a year without one, so it only has to be within the occurrences that
// have a 29 February; every other reference has to be within all of them.
const LEAP_DAY = '02-29';
const hasLeapDay = (occ) => [occ.start.y, occ.end.y].some((y) => isLeapYear(y) && within(occ, { y, m: 2, d: 29 }));
function outside(at, samples) {
  const relevant = at === LEAP_DAY ? samples.filter(hasLeapDay) : samples;
  if (at === LEAP_DAY && !relevant.length) return samples.length > 0;
  return relevant.some((occ) => !within(occ, dayIn(at, occ)));
}

/**
 * What's wrong with a day an experience names (a named day, a countdown), given its schedule:
 * it has to be a day the experience is on, in every year it comes round.
 */
function checkDay(at, label, schedule, samples) {
  const bad = checkDayRef(at, label);
  if (bad.length) return bad;
  if (!schedule || schedule.type === 'manual') return [`${label}: an experience without dates (a manual schedule) has no days to name`];
  if (usesMain(at) && !hasMain(schedule)) return [`${label} is “${at}”, but the schedule has no main day (give it one, or name the date)`];
  if (typeof at === 'string' && !usesMain(at) && schedule.type === 'movable') return [`${label}: a movable date's days are 'main', 'main±n' or counted from the start, not a month and day`];
  if (outside(at, samples)) return [`${label} (${at}) isn’t within the schedule`];
  return [];
}

/**
 * The same for phase keyframes, which may reach outside the occurrence (a keyframe before the
 * start sets where the level comes from): only a reference that names no day at all (a month
 * and day the schedule never has, 'main' without a main day) is refused, since it'd be dropped.
 */
function checkPhaseDays(phases, schedule, samples) {
  if (!Array.isArray(phases)) return [];
  const errors = [];
  phases.forEach((p, i) => {
    const at = p?.at;
    const label = `phases[${i}].at`;
    if (checkDayRef(at, label).length) return; // checkPhases has said so
    if (schedule.type === 'manual') errors.push(`${label}: an experience without dates (a manual schedule) has no days for keyframes`);
    else if (usesMain(at) && !hasMain(schedule)) errors.push(`${label} is “${at}”, but the schedule has no main day (give it one, or name the date)`);
    else if (typeof at === 'string' && !usesMain(at)) {
      if (schedule.type === 'movable') errors.push(`${label}: a movable date's days are 'main', 'main±n' or counted from the start, not a month and day`);
      else if (outside(at, samples)) errors.push(`${label} (${at}) isn’t within the schedule`);
    }
  });
  return errors;
}

function checkDays(days, schedule, samples) {
  if (days === undefined) return [];
  if (!Array.isArray(days) || days.length > 16) return ['days must be a list of up to 16 { at, name, greeting }'];
  const errors = [];
  const seen = new Set();
  days.forEach((d, i) => {
    const label = `days[${i}]`;
    if (!isObject(d)) {
      errors.push(`${label} must be { at, name?, greeting? }`);
      return;
    }
    const unknown = Object.keys(d).filter((k) => !['at', 'name', 'greeting'].includes(k));
    if (unknown.length) errors.push(`${label} has unknown fields: ${unknown.join(', ')}`);
    errors.push(...checkDay(d.at, `${label}.at`, schedule, samples));
    if (d.name === undefined && d.greeting === undefined) errors.push(`${label} needs a name, a greeting or both`);
    if (d.name !== undefined && !text(d.name, 40)) errors.push(`${label}.name must be 1–40 characters`);
    if (d.greeting !== undefined && !text(d.greeting, 60)) errors.push(`${label}.greeting must be 1–60 characters`);
    const key = JSON.stringify(d.at);
    if (seen.has(key)) errors.push(`${label} names the same day as another`);
    seen.add(key);
  });
  return errors;
}

function checkIsland(island, schedule, samples) {
  if (island === undefined) return [];
  if (!isObject(island)) return ['island must be { title?, icon?, countdown? }'];
  const errors = [];
  const unknown = Object.keys(island).filter((k) => !['title', 'icon', 'countdown'].includes(k));
  if (unknown.length) errors.push(`island has unknown fields: ${unknown.join(', ')}`);
  if (island.title !== undefined && !text(island.title, 40)) errors.push('island.title must be 1–40 characters');
  if (island.icon !== undefined && !ICONS.includes(island.icon)) errors.push(`island.icon must be one of ${ICONS.join(', ')}`);
  if (island.countdown !== undefined) errors.push(...checkDay(island.countdown, 'island.countdown', schedule, samples));
  return errors;
}

function checkOptions(options) {
  if (options === undefined) return [];
  if (!Array.isArray(options) || options.length > 8) return ['options must be a list of up to 8 settings'];
  const errors = [];
  const ids = new Set();
  options.forEach((o, i) => {
    const label = `options[${i}]`;
    if (!isObject(o)) {
      errors.push(`${label} must be { id, label, type, … }`);
      return;
    }
    const allowed = o.type === 'select' ? ['id', 'label', 'type', 'choices', 'default'] : ['id', 'label', 'type', 'default'];
    const unknown = Object.keys(o).filter((k) => !allowed.includes(k));
    if (unknown.length) errors.push(`${label} has unknown fields: ${unknown.join(', ')}`);
    if (typeof o.id !== 'string' || !OPTION_ID.test(o.id) || RESERVED_OPTIONS.includes(o.id)) errors.push(`${label}.id must be a camelCase name (not ${RESERVED_OPTIONS.join(' or ')})`);
    else if (ids.has(o.id)) errors.push(`${label}.id “${o.id}” is used twice`);
    ids.add(o.id);
    if (!text(o.label, 40)) errors.push(`${label}.label must be 1–40 characters`);
    if (o.type === 'switch') {
      if (typeof o.default !== 'boolean') errors.push(`${label}.default must be true or false`);
    } else if (o.type === 'select') {
      const choices = Array.isArray(o.choices) ? o.choices : [];
      const valid = choices.length >= 2 && choices.length <= 8 && choices.every((c) => isObject(c) && typeof c.value === 'string' && c.value.length > 0 && c.value.length <= 40 && text(c.label, 40));
      if (!valid) errors.push(`${label}.choices must be 2–8 { value, label }`);
      else if (new Set(choices.map((c) => c.value)).size !== choices.length) errors.push(`${label}.choices has a value twice`);
      else if (!choices.some((c) => c.value === o.default)) errors.push(`${label}.default must be one of its choices`);
    } else errors.push(`${label}.type must be 'select' or 'switch'`);
  });
  return errors;
}

const deepFreeze = (v) => {
  if (v && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v)) deepFreeze(x);
  }
  return v;
};
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** How an experience recurs, from its schedule (for display and documentation). */
export const recurrenceOf = (schedule) => ({ annual: 'yearly', movable: 'yearly', range: 'once', season: 'every season', manual: 'when chosen' })[schedule.type];

/**
 * Checks an experience definition and fills in its defaults. Throws ExperienceConfigError,
 * listing everything that's wrong, rather than registering half of one.
 *
 *   id, name, description, category, role, enabled, priority, regions
 *   schedule, phases   when it's on, and how far it has come each day (calendar.js)
 *   effects, effectsMode ('add' to the base's, or 'replace' them), interactions
 *   visual       plain data the effects and its module read (the snowman's hat)
 *   soundscape   { scene, title, body }: offered, never played by itself
 *   transitions  { enter, exit }
 *   days         [{ at, name?, greeting? }]: named days ('Christmas Eve') and their greetings
 *   island       { title?, icon?, countdown? }: what the Dynamic Island shows for it
 *   options      [{ id, label, type: 'select' | 'switch', choices?, default }]: its own
 *                settings, shown in Settings → Seasons and handed to its module
 */
export function defineExperience(input) {
  if (!isObject(input)) throw new ExperienceConfigError(null, ['an experience must be an object']);
  const errors = [];
  const { id } = input;
  const unknown = Object.keys(input).filter((k) => !FIELDS.includes(k));
  if (unknown.length) errors.push(`unknown ${unknown.length > 1 ? 'fields' : 'field'} ${unknown.map((k) => `“${k}”`).join(', ')} (an experience has only ${FIELDS.join(', ')})`);
  if (typeof id !== 'string' || !ID.test(id)) errors.push('id must be 2–41 lower-case letters, digits and hyphens');
  if (typeof input.name !== 'string' || !input.name.trim() || input.name.length > 60) errors.push('name must be 1–60 characters');
  if (input.description !== undefined && (typeof input.description !== 'string' || input.description.length > 300)) errors.push('description must be text up to 300 characters');
  const category = CATEGORIES[input.category];
  if (!category) errors.push(`category must be one of ${Object.keys(CATEGORIES).join(', ')}`);
  if (input.role !== undefined && input.role !== 'base' && input.role !== 'occasion') errors.push("role must be 'base' or 'occasion'");
  if (input.enabled !== undefined && typeof input.enabled !== 'boolean') errors.push('enabled must be true or false');
  const scheduleErrors = checkSchedule(input.schedule);
  errors.push(...scheduleErrors);
  errors.push(...checkPhases(input.phases));
  if (input.priority !== undefined && !(typeof input.priority === 'number' && input.priority >= 0 && input.priority <= 1000)) errors.push('priority must be 0–1000');
  if (input.regions !== undefined) {
    if (!Array.isArray(input.regions) || !input.regions.length) errors.push("regions must be a list ('all', or region ids)");
    else for (const r of input.regions) if (r !== 'all' && !getRegion(r)) errors.push(`region “${r}” isn’t registered`);
  }
  errors.push(...checkIds(input.effects, 'effects'), ...checkIds(input.interactions, 'interactions'));
  if (input.effectsMode !== undefined && input.effectsMode !== 'add' && input.effectsMode !== 'replace') errors.push("effectsMode must be 'add' or 'replace'");
  if (input.visual !== undefined && !(isObject(input.visual) && isPlainData(input.visual))) errors.push('visual must be plain data (no code)');
  if (input.soundscape !== undefined && input.soundscape !== null && !(isObject(input.soundscape) && isPlainData(input.soundscape))) errors.push('soundscape must be plain data, or null');
  errors.push(...checkTransitions(input.transitions));
  // Days are checked against the schedule, so only once the schedule (and the regions, which
  // give a season its dates) are right.
  if (!scheduleErrors.length) {
    const regions = Array.isArray(input.regions) ? input.regions.filter((r) => r === 'all' || getRegion(r)) : ['all'];
    const samples = samplesFor(input.schedule, regions);
    if (input.schedule.type === 'season' && !samples.length) errors.push(`schedule.season “${input.schedule.season}” isn’t a season of ${regions.includes('all') ? 'any region' : 'its regions'}`);
    errors.push(...checkPhaseDays(input.phases, input.schedule, samples));
    errors.push(...checkDays(input.days, input.schedule, samples), ...checkIsland(input.island, input.schedule, samples));
  }
  errors.push(...checkOptions(input.options));
  if (errors.length) throw new ExperienceConfigError(typeof id === 'string' ? id : null, errors);

  const t = input.transitions || {};
  return deepFreeze({
    id,
    name: input.name.trim(),
    description: input.description || '',
    category: input.category,
    role: input.role || category.role,
    enabled: input.enabled ?? true,
    schedule: copy(input.schedule),
    recurrence: recurrenceOf(input.schedule),
    phases: copy(input.phases) || [],
    regions: input.regions ? [...input.regions] : ['all'],
    priority: input.priority ?? category.priority,
    effects: [...(input.effects || [])],
    effectsMode: input.effectsMode || 'add',
    interactions: [...(input.interactions || [])],
    visual: copy(input.visual) || {},
    soundscape: copy(input.soundscape) || null,
    transitions: { enter: { ...DEFAULT_TRANSITIONS.enter, ...t.enter }, exit: { ...DEFAULT_TRANSITIONS.exit, ...t.exit } },
    days: copy(input.days) || [],
    island: input.island ? { title: input.island.title?.trim() || input.name.trim(), icon: input.island.icon ?? null, countdown: input.island.countdown ?? null } : null,
    options: copy(input.options) || [],
  });
}

/**
 * An experience's settings: each of its options, the user's value when it's one the option
 * allows, its default otherwise. (The user's own values are kept by prefs.js.)
 */
export function optionValues(config, own = {}) {
  const out = {};
  for (const o of config?.options || []) {
    const v = own?.[o.id];
    const ok = o.type === 'switch' ? typeof v === 'boolean' : o.choices.some((c) => c.value === v);
    out[o.id] = ok ? v : o.default;
  }
  return out;
}
