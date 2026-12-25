// What the Dynamic Island says about what's on (SeasonalIsland.jsx), worked out from the
// Seasonal Engine's state and what the running effects add to it (homeParts.js). Plain data:
// the island only renders it, so it's the same for any experience and any effect.
//
//   the experience   its title and icon (its `island` data), and its line: today's name
//                    ('Christmas Eve'), or the days until its countdown day
//   the effects      each running effect's line ('Snowing', 'Snowfall paused'), and its buttons
//                    (Pause snowfall). An urgent line (paused, a snowman going up) is shown in
//                    place of the experience's own; an ordinary one only when it has none.

import { dayLabel } from '../settings/seasonsText';

/** 'Winter Wonderland'; 'Christmas and Winter Wonderland'; 'A, B and C'. */
export function listNames(names) {
  if (names.length < 2) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The experience's own line: { short, long }, or null when it has nothing to say today. */
export function occasionText(info) {
  if (!info) return null;
  if (info.preview) return { short: info.title, long: 'Preview' };
  if (info.day) return { short: info.day, long: info.day };
  if (info.daysLeft === 1) return { short: '1 day', long: `${info.title} is tomorrow` };
  if (info.daysLeft) return { short: `${info.daysLeft} days`, long: `${info.daysLeft} days until ${info.title}` };
  return null;
}

// Something is still being fetched or started: the island waits for it rather than showing a
// line that changes a moment later.
const settling = (units) => Object.values(units || {}).some((s) => s === 'waiting' || s === 'loading');

/**
 * The island's content, or null when there's nothing to show:
 *   { id, title, icon, text: { short, long }, actions, controlsLabel, offLabel }
 * `info`: islandInfo(state) (libs/seasonal); `parts`: what the running effects add,
 * each { status: { short, long }, urgent, actions: [{ id, label, icon, onClick, primary }] }.
 */
export function islandModel(state, info, parts = []) {
  if (!info || !state?.started || !state.shown?.includes(info.id) || settling(state.units)) return null;
  const urgent = parts.find((p) => p.urgent && p.status);
  const text = urgent?.status
    || occasionText(info)
    || parts.find((p) => p.status)?.status
    || { short: info.title, long: info.until ? `On until ${dayLabel(info.until)}` : 'On' };
  const names = [state.occasion, state.base].filter(Boolean).map((e) => e.name);
  return {
    id: info.id,
    title: info.title,
    icon: info.icon,
    text,
    actions: parts.flatMap((p) => p.actions || []),
    controlsLabel: `${info.title} controls`,
    offLabel: state.preview ? 'End the preview' : `Turn off ${listNames(names)}`,
  };
}
