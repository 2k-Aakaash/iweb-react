// Words for the Seasonal Engine's state, shared by Settings → Seasons and Settings → Appearance.

import { fromISO } from '../../libs/seasonal/calendar';

/** '2026-12-15' → '15 December' (in the user's own language). */
export function dayLabel(iso, withYear = false) {
  const d = fromISO(iso);
  if (!d) return '';
  return new Date(d.y, d.m - 1, d.d).toLocaleDateString(undefined, withYear ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' });
}

/** One line on what's on now. */
export function seasonalSummary(state) {
  if (!state) return '';
  const names = [state.base, state.occasion].filter(Boolean).map((e) => e.name);
  if (state.mode === 'preview') return `Previewing ${state.occasion?.name || state.base?.name} for this session.`;
  if (state.choice === 'off') return 'Off: nothing seasonal is shown.';
  if (state.mode === 'manual') return names.length ? `Showing ${names.join(' with ')}, as you chose.` : 'Choose what to show.';
  if (names.length) {
    const until = state.occasion?.end ? `, until ${dayLabel(state.occasion.end)}` : '';
    // Two occasions on the same day: one shows at a time (the resolver's choice).
    const also = state.overlapping?.length ? ` Also today: ${state.overlapping.map((o) => o.name).join(', ')} (one occasion shows at a time).` : '';
    return `On now: ${names.join(' with ')}${until}.${also}`;
  }
  return state.next ? `Nothing seasonal today. Next: ${state.next.name}, from ${dayLabel(state.next.start)}.` : 'Nothing seasonal today.';
}
