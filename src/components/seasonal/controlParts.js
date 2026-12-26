import SnowControls from '../winter/SnowControls';
import RainControls from '../rain/RainControls';

// Each effect provider's part of Control Center's Seasons module (SeasonalControlView.jsx), by
// provider id: a component given { state } (the Seasonal Engine's), shown while what's on uses
// that provider. A provider with no controls has no entry.

export const CONTROL_PARTS = Object.freeze({
  snow: SnowControls,
  rain: RainControls,
});
