import { usePref } from '../../libs/prefs/storedPref';
import { setWinter, winterPref } from '../../libs/winter/prefs';
import { useWinterStatus, winterController } from '../../libs/winter/status';
import { SnowflakeIcon } from './winterIcons';

// What the snow adds to the homepage's seasonal surfaces while it falls (registered in
// components/seasonal/homeParts.js): its line on the Dynamic Island, its buttons there, and
// the word on Control Center's Seasons tile when it's paused.

const SHORT = { none: 'Snowing', rolling: 'Snowball', base: 'Building', middle: 'Building', complete: 'Snowman' };
const LONG = {
  none: 'Snow is falling',
  rolling: 'Rolling a snowball',
  base: 'Building a snowman: the base',
  middle: 'Building a snowman: add the head',
  complete: 'Your snowman is finished',
};

/**
 * The snow's line: { short, long, urgent }. Urgent (shown in place of the experience's own
 * line, its day or countdown) while it's paused or a snowman is going up.
 */
export function snowStatus(status, settings) {
  if (settings.paused) return { short: 'Paused', long: 'Snowfall paused', urgent: true };
  const stage = status.stage || 'none';
  // Two balls already make a little snowman.
  if (stage === 'middle' && status.snowman?.small) return { short: 'Snowman', long: 'A little snowman: add a head to make him taller', urgent: true };
  return { short: SHORT[stage] || SHORT.none, long: LONG[stage] || LONG.none, urgent: stage !== 'none' };
}

const PLAY = <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>;
const PAUSE = <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" /></svg>;

/** `active`: the snow is part of what's on. Null while it isn't falling. */
export function useSnowHome(active) {
  const settings = usePref(winterPref);
  const status = useWinterStatus();
  if (!active || !status.running) return null;
  const { urgent, ...text } = snowStatus(status, settings);
  return {
    status: text,
    urgent,
    tile: settings.paused ? 'Paused' : null,
    actions: [
      {
        id: 'pause',
        primary: true,
        label: settings.paused ? 'Resume snowfall' : 'Pause snowfall',
        icon: settings.paused ? PLAY : PAUSE,
        onClick: () => setWinter({ paused: !settings.paused }),
      },
      status.stage === 'complete' && {
        id: 'wave',
        label: 'Wave hello (poke the snowman)',
        icon: <SnowflakeIcon size={20} />,
        onClick: () => winterController()?.poke(),
      },
    ].filter(Boolean),
  };
}
