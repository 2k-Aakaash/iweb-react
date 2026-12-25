import { SEASONAL_ICONS } from './icons';

/** An experience's glyph (icons.js): its icon, or with none, the first letter of `title`. */
export function SeasonalIcon({ name, title = '', size = 16 }) {
  const Icon = name ? SEASONAL_ICONS[name] : null;
  if (Icon) return <Icon size={size} />;
  return (
    <span className="seasonal-initial" aria-hidden="true" style={{ fontSize: Math.round(size * 0.8) }}>
      {(title.trim()[0] || '·').toUpperCase()}
    </span>
  );
}
