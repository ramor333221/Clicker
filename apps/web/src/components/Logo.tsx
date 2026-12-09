/** Klikerim mark: a keypad key being pressed, sending out ripples. Animated, pure SVG. */
export function LogoMark({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      <circle
        cx="32"
        cy="32"
        r="14"
        fill="none"
        stroke="#B9A6FF"
        strokeWidth="3"
        className="logo-ripple"
      />
      <circle
        cx="32"
        cy="32"
        r="14"
        fill="none"
        stroke="#3DDBB0"
        strokeWidth="3"
        className="logo-ripple logo-ripple-2"
      />
      <g className="logo-key">
        <rect x="16" y="18" width="32" height="30" rx="11" fill="#4B32B8" />
        <rect x="16" y="14" width="32" height="30" rx="11" fill="#FFC94D" />
        <text
          x="32"
          y="36"
          textAnchor="middle"
          fontSize="18"
          fontWeight="700"
          fill="#160F33"
          fontFamily="var(--font-display)"
        >
          1
        </text>
      </g>
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      <span className={`font-display text-2xl ${light ? 'text-white' : 'text-ink'}`}>קליקרים</span>
    </span>
  );
}
