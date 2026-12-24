// Winter Wonderland's small glyphs (original artwork).

export function SnowflakeIcon({ size = 16, className }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true" focusable="false">
      {[0, 60, 120].map((a) => (
        <g key={a} transform={`rotate(${a} 12 12)`}>
          <path d="M12 2.5v19" />
          <path d="M9.2 4.6 12 7l2.8-2.4M9.2 19.4 12 17l2.8 2.4" />
        </g>
      ))}
    </svg>
  );
}

/** An accessory's glyph: eyes, nose, mouth, arms, scarf or hat. */
export function DressIcon({ kind, size = 18 }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false };
  switch (kind) {
    case 'eyes':
      return (
        <svg {...common}>
          <circle cx="8" cy="12" r="2.6" fill="currentColor" />
          <circle cx="16" cy="12" r="2.6" fill="currentColor" />
        </svg>
      );
    case 'nose':
      return (
        <svg {...common}>
          <path d="M4 10.5c0-1 .8-1.6 1.7-1.4L20 12l-14.3 2.9c-.9.2-1.7-.4-1.7-1.4z" fill="#f2862e" />
          <path d="M8 10.4v3.2M11.5 11v2" stroke="rgba(120,50,10,.6)" strokeWidth="1" />
        </svg>
      );
    case 'mouth':
      return (
        <svg {...common}>
          {[[6, 11], [8.8, 13.6], [12, 14.6], [15.2, 13.6], [18, 11]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.5" fill="currentColor" />)}
        </svg>
      );
    case 'arms':
      return (
        <svg {...common} fill="none" stroke="#9a6a43" strokeWidth="2" strokeLinecap="round">
          <path d="M3.5 18 20 7" />
          <path d="M14.5 10.6 15.5 5.8M17 9l3.6 1.6" strokeWidth="1.5" />
        </svg>
      );
    case 'scarf':
      return (
        <svg {...common}>
          <rect x="3.5" y="7" width="17" height="5" rx="2.5" fill="#c62d3a" />
          <path d="M13.5 10.5h4.2l-1.2 9h-4.2z" fill="#a51f2c" />
          <path d="M13.2 15.6h4" stroke="#efe5d3" strokeWidth="1.3" />
        </svg>
      );
    case 'hat':
      return (
        <svg {...common}>
          <path d="M5 16c0-6 2.8-9.5 7-9.5s7 3.5 7 9.5z" fill="#b3222f" />
          <rect x="4" y="15" width="16" height="4.2" rx="2" fill="#c62d3a" />
          <path d="M5.5 11.6h13" stroke="#efe5d3" strokeWidth="1.4" />
          <circle cx="12" cy="5.2" r="2.6" fill="#f4ecdc" />
        </svg>
      );
    default:
      return null;
  }
}
