const K = "#221E22";
const P = "#FF4365";
const Y = "#FFD23F";
const C = "#F5F1E6";
const PTS = "28,134 64,110 92,122 124,88 150,96 176,56 214,46";

export function HowDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <pattern id="hw-ht" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
          <circle cx="3" cy="3" r="1.3" fill={K} />
        </pattern>
        <filter id="hw-rough">
          <feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves={2} seed={7} />
          <feDisplacementMap in="SourceGraphic" scale={2.2} />
        </filter>
        <filter id="hw-rough-b">
          <feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves={2} seed={5} />
          <feDisplacementMap in="SourceGraphic" scale={3} />
        </filter>
      </defs>
    </svg>
  );
}

export function HowHero() {
  return (
    <svg viewBox="0 0 250 170" width="100%" role="img" aria-label="Cut-paper price line crossing a dashed target line">
      <g filter="url(#hw-rough-b)">
        <rect x="18" y="18" width="220" height="136" rx="10" fill={P} transform="translate(6,5)" />
        <rect x="14" y="16" width="220" height="136" rx="10" fill={Y} stroke={K} strokeWidth="4" />
        <rect x="14" y="16" width="220" height="136" rx="10" fill="url(#hw-ht)" opacity=".14" />
        <polygon points="14,110 234,58 234,152 14,152" fill={K} opacity=".12" />
        <path d="M14 66 L234 66" stroke={K} strokeWidth="4" strokeDasharray="10 8" />
        <polyline points={PTS} fill="none" stroke={P} strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" transform="translate(4,3)" opacity=".55" />
        <polyline points={PTS} fill="none" stroke={K} strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="214" cy="46" r="10" fill={P} stroke={K} strokeWidth="4" />
      </g>
    </svg>
  );
}

const SPOTS = [
  <g key="0" transform="rotate(-35 32 32)">
    <rect x="9" y="26" width="44" height="14" rx="2" fill={P} transform="translate(3 3)" />
    <rect x="15" y="25" width="29" height="14" fill={Y} stroke={K} strokeWidth="3" />
    <rect x="15" y="25" width="29" height="14" fill="url(#hw-ht)" opacity=".18" />
    <rect x="7" y="25" width="9" height="14" rx="2" fill={P} stroke={K} strokeWidth="3" />
    <polygon points="44,25 57,32 44,39" fill={C} stroke={K} strokeWidth="3" strokeLinejoin="round" />
    <polygon points="52.5,29.6 57,32 52.5,34.4" fill={K} />
  </g>,
  <g key="1" transform="rotate(-8 32 32)">
    <path d="M10 17H54V47H10a5 5 0 0 0 0-8V25a5 5 0 0 0 0-8Z" fill={Y} transform="translate(3 3)" />
    <path d="M8 15H52V45H8a5 5 0 0 0 0-8V23a5 5 0 0 0 0-8Z" fill={P} stroke={K} strokeWidth="3" />
    <path d="M8 15H52V45H8Z" fill="url(#hw-ht)" opacity=".16" />
    <path d="M40 15V45" stroke={K} strokeWidth="2.5" strokeDasharray="3 3.5" />
    <rect x="16" y="24" width="18" height="4" fill={K} />
    <rect x="16" y="32" width="12" height="4" fill={C} stroke={K} strokeWidth="1.5" />
  </g>,
  <g key="2">
    <path d="M22 31V22a10 10 0 0 1 20 0v9" fill="none" stroke={K} strokeWidth="5" strokeLinecap="round" />
    <rect x="15" y="30" width="34" height="26" rx="4" fill={P} transform="translate(3 3)" />
    <rect x="13" y="29" width="34" height="26" rx="4" fill={Y} stroke={K} strokeWidth="3" />
    <rect x="13" y="29" width="34" height="26" rx="4" fill="url(#hw-ht)" opacity=".16" />
    <circle cx="30" cy="40" r="3.5" fill={K} />
    <rect x="28.5" y="41" width="3" height="7" fill={K} />
  </g>,
  <g key="3">
    <circle cx="35" cy="39" r="20" fill={P} opacity=".9" />
    <rect x="27" y="7" width="10" height="7" rx="1.5" fill={Y} stroke={K} strokeWidth="3" />
    <circle cx="32" cy="36" r="20" fill={C} stroke={K} strokeWidth="3.5" />
    <path d="M32 36L32 16A20 20 0 0 1 50.8 29.2Z" fill={P} />
    <path d="M32 36L32 16A20 20 0 0 1 50.8 29.2Z" fill="url(#hw-ht)" opacity=".2" />
    <line x1="32" y1="36" x2="44" y2="27" stroke={K} strokeWidth="3.5" strokeLinecap="round" />
    <circle cx="32" cy="36" r="3" fill={K} />
  </g>,
  <g key="4">
    <g transform="translate(3 3)" fill={P}>
      <ellipse cx="32" cy="47" rx="18" ry="6" />
      <rect x="14" y="27" width="36" height="20" />
      <ellipse cx="32" cy="27" rx="18" ry="6" />
    </g>
    {[47, 39, 31].map((y) => (
      <g key={y}>
        <path d={`M14 ${y - 6}v6a18 6 0 0 0 36 0v-6`} fill={Y} stroke={K} strokeWidth="3" />
        <ellipse cx="32" cy={y - 6} rx="18" ry="6" fill={Y} stroke={K} strokeWidth="3" />
      </g>
    ))}
    <ellipse cx="32" cy="25" rx="18" ry="6" fill="url(#hw-ht)" opacity=".18" />
    <text x="32" y="28" textAnchor="middle" fontFamily="Schibsted Grotesk" fontWeight="900" fontSize="9" fill={K}>
      $
    </text>
  </g>,
];

export function StepSpot({ i }: { i: number }) {
  return (
    <svg className="hw-spot" viewBox="0 0 64 64" aria-hidden="true">
      <g filter="url(#hw-rough)">{SPOTS[i]}</g>
    </svg>
  );
}
