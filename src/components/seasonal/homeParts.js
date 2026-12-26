import { activeProviders } from '../../libs/seasonal';
import { useSnowHome } from '../winter/snowHome';
import { useRainHome } from '../rain/rainHome';

// What each effect provider adds to the homepage's seasonal surfaces (the Dynamic Island and
// Control Center's Seasons tile), by provider id: a hook, `useHome(active)`, giving null or
//   { status: { short, long }, urgent, tile, actions: [{ id, label, icon, onClick, primary }] }
// The surfaces themselves are the same for any experience (island.js); a provider with nothing
// to add simply has no entry.

const HOME_PARTS = Object.freeze([
  { provider: 'snow', useHome: useSnowHome },
  { provider: 'rain', useHome: useRainHome },
]);

/** What the running effects add, for the experiences shown in `state`. */
export function useHomeParts(state) {
  const active = activeProviders(state);
  // A fixed list: every part's hook runs on every render, in the same order.
  return HOME_PARTS.map((part) => part.useHome(active.includes(part.provider))).filter(Boolean);
}
