import { SnowflakeIcon } from '../winter/winterIcons';
import { RainIcon } from '../rain/rainIcons';

// The glyphs an experience can name for itself (its `island.icon`: libs/seasonal/schema.js,
// ICONS). Every name the schema accepts has one here (tested); SeasonalIcon draws them.

export const SEASONAL_ICONS = Object.freeze({
  snowflake: SnowflakeIcon,
  rain: RainIcon,
});
