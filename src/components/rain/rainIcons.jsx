// The rain's glyph (original artwork): a cloud with rain falling from it, drawn like the
// snowflake (24 × 24, a 1.7 stroke, round ends), for an experience's island.icon ('rain').

export function RainIcon({ size = 16, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M7 15.2h10a3.6 3.6 0 0 0 .2-7.2 5.2 5.2 0 0 0-9.9 1.3A3 3 0 0 0 7 15.2z" />
      <path d="M8.6 18.1 7.7 20.5M12.6 18.1l-.9 2.4M16.6 18.1l-.9 2.4" />
    </svg>
  );
}
