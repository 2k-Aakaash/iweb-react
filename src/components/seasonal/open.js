// Opening the seasonal surfaces from anywhere: Control Center's Seasons module and
// Settings → Seasons.

import { OPEN_CONTROL_CENTER } from '../../libs/controlcenter/controls';

/** Control Center, at its Seasons module (opened even when the tile isn't on the grid). */
export const openSeasonalControls = () => window.dispatchEvent(new CustomEvent(OPEN_CONTROL_CENTER, { detail: { view: 'winter' } }));

/** Settings → Seasons. */
export const openSeasonsSettings = () => window.dispatchEvent(new CustomEvent('settings:open', { detail: { tab: 'seasons' } }));
