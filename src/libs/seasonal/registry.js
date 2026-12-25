// The registries: which seasonal experiences exist, and which effects can be drawn.
//
// The engine never names an experience or an effect itself. It asks the experience registry
// what's registered, and the effect registry who draws an effect, so adding the next season is
// a registration, not a change to the engine.

import { defineExperience } from './schema.js';

/**
 * Experiences, in the order they were registered.
 *   register(definition, { load })  checks it (schema.js) and adds it; `load`, optional, is a
 *                                   function returning a promise of the experience's module
 *                                   (its decorations), fetched only while it's on
 */
export function createExperienceRegistry() {
  const entries = new Map();
  return {
    register(input, { load = null } = {}) {
      const config = defineExperience(input);
      if (entries.has(config.id)) throw new Error(`An experience called “${config.id}” is already registered.`);
      if (load !== null && typeof load !== 'function') throw new TypeError(`Experience “${config.id}”: load must be a function returning a module.`);
      entries.set(config.id, { config, load });
      return config;
    },
    unregister: (id) => entries.delete(id),
    has: (id) => entries.has(id),
    get: (id) => entries.get(id)?.config ?? null,
    loader: (id) => entries.get(id)?.load ?? null,
    list: () => [...entries.values()].map((e) => e.config),
  };
}

const TOKEN = /^[a-z][a-z0-9-]{1,40}$/;
const LEVELS = ['low', 'balanced', 'high', 'ultra'];
const PROVIDER_FIELDS = ['id', 'name', 'provides', 'interactions', 'frameRates', 'autoCeiling', 'load', 'settings', 'configure'];

/**
 * Effects, by the provider that draws them. One provider may draw several effects (the snow
 * module draws snowfall, the snow lying on everything and the pointer's wind, in one renderer
 * and one loop), and each effect has exactly one provider, so two experiences asking for
 * snowfall share one snow, never two.
 *
 *   register({ id, name, provides: [effect ids], interactions: [ids], frameRates?, autoCeiling?,
 *              load, settings?: { get, subscribe }, configure?(context) })
 *     frameRates   { low, balanced, high, ultra }: the frames a second it draws at each quality
 *                  level, for the shared frame budget (budget.js); autoCeiling: the highest level
 *                  Automatic may take it to. An effect that doesn't draw in frames has neither.
 *     load         () => Promise<module>: the provider's code, fetched only when it's needed
 *     settings     the provider's own stored settings, if it has any (the engine follows them)
 *     configure    turns what the experiences ask for into the provider's config (plain data)
 * Nothing else: a field nothing reads is refused, as an experience's is. What a provider draws
 * with (WebGL, Canvas 2D, CSS) and what it falls back to is its own module's business.
 */
export function createEffectRegistry() {
  const providers = new Map();
  const byEffect = new Map();
  return {
    register(def) {
      const errors = [];
      if (!def || typeof def !== 'object') throw new TypeError('An effect provider must be an object.');
      if (typeof def.id !== 'string' || !TOKEN.test(def.id)) errors.push('id must be lower-case letters, digits and hyphens');
      if (providers.has(def.id)) errors.push(`a provider called “${def.id}” is already registered`);
      if (!Array.isArray(def.provides) || !def.provides.length || !def.provides.every((x) => typeof x === 'string' && TOKEN.test(x))) errors.push('provides must list the effect ids it draws');
      else for (const e of def.provides) if (byEffect.has(e)) errors.push(`effect “${e}” is already drawn by “${byEffect.get(e)}”`);
      if (def.interactions !== undefined && !(Array.isArray(def.interactions) && def.interactions.every((x) => typeof x === 'string' && TOKEN.test(x)))) errors.push('interactions must be a list of ids');
      const unknown = Object.keys(def).filter((k) => !PROVIDER_FIELDS.includes(k));
      if (unknown.length) errors.push(`unknown ${unknown.length > 1 ? 'fields' : 'field'} ${unknown.join(', ')} (a provider has only ${PROVIDER_FIELDS.join(', ')})`);
      if (def.frameRates !== undefined && !(def.frameRates && LEVELS.every((l) => Number.isInteger(def.frameRates[l]) && def.frameRates[l] >= 1 && def.frameRates[l] <= 120))) errors.push(`frameRates must give ${LEVELS.join(', ')} each 1–120 frames a second`);
      if (def.autoCeiling !== undefined && !LEVELS.includes(def.autoCeiling)) errors.push(`autoCeiling must be one of ${LEVELS.join(', ')}`);
      if (typeof def.load !== 'function') errors.push('load must be a function returning the provider’s module');
      if (def.configure !== undefined && typeof def.configure !== 'function') errors.push('configure must be a function');
      if (def.settings !== undefined && !(def.settings && typeof def.settings.get === 'function' && typeof def.settings.subscribe === 'function')) errors.push('settings must be a store with get and subscribe');
      if (errors.length) throw new Error(`Effect provider “${def.id}”: ${errors.join('; ')}`);
      const entry = Object.freeze({ name: def.id, interactions: [], ...def, provides: [...def.provides] });
      providers.set(def.id, entry);
      for (const e of entry.provides) byEffect.set(e, def.id);
      return entry;
    },
    get: (id) => providers.get(id) ?? null,
    providerOf: (effect) => providers.get(byEffect.get(effect)) ?? null,
    list: () => [...providers.values()],
    /**
     * Who draws `effects`: { providers: [{ provider, effects }], unknown: [ids] }. Unknown effects
     * (an experience asking for something no provider draws yet) are skipped, never fatal.
     */
    plan(effects) {
      const out = new Map();
      const unknown = [];
      for (const e of effects) {
        const p = providers.get(byEffect.get(e));
        if (!p) {
          unknown.push(e);
          continue;
        }
        if (!out.has(p.id)) out.set(p.id, { provider: p, effects: [] });
        out.get(p.id).effects.push(e);
      }
      return { providers: [...out.values()], unknown };
    },
  };
}
