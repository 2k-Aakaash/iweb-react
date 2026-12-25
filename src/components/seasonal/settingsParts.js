import SnowSettings from '../winter/SnowSettings';

// Each effect provider's settings in Settings → Seasons, by provider id: a component given
// { active, usedBy, interactions } (active: something on now uses it; usedBy: the experiences
// that bring it; interactions: the Seasons setting). Settings shows one for every registered
// provider that has an entry here, in registration order.

export const SETTINGS_PARTS = Object.freeze({
  snow: SnowSettings,
});
