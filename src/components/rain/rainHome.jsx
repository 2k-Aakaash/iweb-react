import { usePref } from '../../libs/prefs/storedPref';
import { rainPref, setRain } from '../../libs/rain/prefs';
import { useRainStatus } from '../../libs/rain/status';

// What the rain adds to the homepage's seasonal surfaces while it falls (registered in
// components/seasonal/homeParts.js): its line on the Dynamic Island, its button there, and the
// word on Control Center's Seasons tile when it's paused.

const LONG = { drizzle: 'A drizzle is falling', light: 'Light rain is falling', moderate: 'Rain is falling', heavy: 'Heavy rain is falling' };

/** The rain's line: { short, long, urgent }. Urgent (in place of the experience's own) while it's paused. */
export function rainStatus(settings) {
  if (settings.paused) return { short: 'Paused', long: 'Rain paused', urgent: true };
  return { short: 'Raining', long: LONG[settings.intensity] || LONG.moderate, urgent: false };
}

const PLAY = <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>;
const PAUSE = <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" /></svg>;

/**
 * What the rain adds to the homepage (pure: useRainHome's): its line, its Pause/Resume button and
 * its word on the tile. Null unless it's part of what's on (`active`) and running (`status`, the
 * rain's status.js). `set` changes its settings (prefs.js's setRain).
 */
export function rainHomeParts(active, settings, status, set = setRain) {
  if (!active || !status?.running) return null;
  const { urgent, ...text } = rainStatus(settings);
  return {
    status: text,
    urgent,
    tile: settings.paused ? 'Paused' : null,
    actions: [
      {
        id: 'pause-rain',
        primary: true,
        label: settings.paused ? 'Resume rain' : 'Pause rain',
        icon: settings.paused ? PLAY : PAUSE,
        onClick: () => set({ paused: !settings.paused }),
      },
    ],
  };
}

/** `active`: the rain is part of what's on. Null while it isn't falling. */
export function useRainHome(active) {
  const settings = usePref(rainPref);
  const status = useRainStatus();
  return rainHomeParts(active, settings, status);
}
