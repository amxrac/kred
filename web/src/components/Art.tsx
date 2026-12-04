export function ArtDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <pattern id="kr-ht" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
          <circle cx="3" cy="3" r="1.3" fill="#221E22" />
        </pattern>
        <pattern id="kr-htp" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
          <circle cx="3" cy="3" r="1.4" fill="#FF4365" />
        </pattern>
        <filter id="kr-rough">
          <feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves={2} seed={5} />
          <feDisplacementMap in="SourceGraphic" scale={3} />
        </filter>
      </defs>
    </svg>
  );
}

export function HeroArt() {
  const pts = "28,134 64,110 92,122 124,88 150,96 176,56 214,46";
  return (
    <svg viewBox="0 0 250 170" width="100%" role="img" aria-label="Cut-paper price line crossing a dashed target line">
      <g filter="url(#kr-rough)">
        <rect x="18" y="18" width="220" height="136" rx="10" fill="#FF4365" transform="translate(6,5)" />
        <rect x="14" y="16" width="220" height="136" rx="10" fill="#FFD23F" stroke="#221E22" strokeWidth="4" />
        <rect x="14" y="16" width="220" height="136" rx="10" fill="url(#kr-ht)" opacity=".14" />
        <polygon points="14,110 234,58 234,152 14,152" fill="#221E22" opacity=".12" />
        <path d="M14 66 L234 66" stroke="#221E22" strokeWidth="4" strokeDasharray="10 8" />
        <polyline points={pts} fill="none" stroke="#FF4365" strokeWidth="9" strokeLinejoin="round" strokeLinecap="round" transform="translate(4,3)" opacity=".55" />
        <polyline points={pts} fill="none" stroke="#221E22" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="214" cy="46" r="10" fill="#FF4365" stroke="#221E22" strokeWidth="4" />
      </g>
    </svg>
  );
}

export function TicketArt() {
  return (
    <svg viewBox="0 0 190 110" width="170" aria-hidden="true">
      <g filter="url(#kr-rough)">
        <g transform="rotate(-6 95 55)">
          <path d="M18 22 H128 V90 H18 a9 9 0 0 0 0 -16 V38 a9 9 0 0 0 0 -16Z" fill="#FFD23F" transform="translate(4,3)" />
          <path d="M14 20 H124 V88 H14 a9 9 0 0 0 0 -16 V36 a9 9 0 0 0 0 -16Z" fill="#FF4365" stroke="#221E22" strokeWidth="3.5" />
          <path d="M14 20 H124 V88 H14Z" fill="url(#kr-ht)" opacity=".15" />
          <rect x="34" y="40" width="70" height="8" fill="#221E22" />
          <rect x="34" y="56" width="46" height="8" fill="#F5F1E6" stroke="#221E22" strokeWidth="2" />
        </g>
        <g transform="rotate(9 150 58)">
          <path d="M136 24 H176 V92 H136 Z" fill="#F5F1E6" stroke="#221E22" strokeWidth="3.5" />
          <path d="M136 24 H176 V92 H136 Z" fill="url(#kr-htp)" opacity=".7" />
          <path d="M136 24 V92" stroke="#221E22" strokeWidth="3" strokeDasharray="4 5" />
        </g>
      </g>
    </svg>
  );
}
