import { useId } from 'react';

/**
 * Klikerim mark: a phone keypad of four answer keys (the game's key colours). The keys press in
 * turn and the pressed key sends out a signal ripple. Pure SVG, animated with CSS.
 */
export function LogoMark({ size = 44 }: { size?: number }) {
  // Its own id: with a hidden copy on the page, a shared one would leave the others uncoloured.
  const bg = useId();
  const keys: [number, number, string, string][] = [
    [14, 14, '#6C8CFF', '1'],
    [34, 14, '#FFC94D', '2'],
    [14, 34, '#3DDBB0', '3'],
    [34, 34, '#FF7A6B', '4'],
  ];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="shrink-0"
      style={{ overflow: 'visible' }}
    >
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7B5CFF" />
          <stop offset="1" stopColor="#2A1A6E" />
        </linearGradient>
      </defs>
      <circle
        cx="32"
        cy="32"
        r="20"
        fill="none"
        stroke="#B9A6FF"
        strokeWidth="2.5"
        className="logo-ripple"
      />
      <circle
        cx="32"
        cy="32"
        r="20"
        fill="none"
        stroke="#3DDBB0"
        strokeWidth="2.5"
        className="logo-ripple logo-ripple-2"
      />
      <rect x="6" y="6" width="52" height="52" rx="16" fill={`url(#${bg})`} />
      {keys.map(([x, y, color, label], i) => (
        <g key={label} className="logo-k" style={{ animationDelay: `${i * 0.7}s` }}>
          <rect x={x} y={y + 2.5} width="16" height="16" rx="5.5" fill="rgba(0,0,0,0.35)" />
          <rect x={x} y={y} width="16" height="16" rx="5.5" fill={color} />
          <text
            x={x + 8}
            y={y + 11.8}
            textAnchor="middle"
            fontSize="10"
            fontWeight="700"
            fill="#160F33"
            fontFamily="var(--font-display)"
          >
            {label}
          </text>
        </g>
      ))}
    </svg>
  );
}

const KEY_HUES = ['#6C8CFF', '#FFC94D', '#3DDBB0', '#FF7A6B'];

/**
 * "Clicker" wordmark matched to the mark: the letters sit on a bar of the four key colours, and on
 * dark screens each letter takes a key colour in turn.
 */
export function Logo({
  light = false,
  size = 44,
  tagline = 'חידונים וסקרים בטלפון',
}: {
  light?: boolean;
  size?: number;
  tagline?: string;
}) {
  const big = size > 50;
  return (
    <span className="inline-flex items-center gap-3" dir="ltr">
      <LogoMark size={size} />
      <span className="flex flex-col items-start leading-none">
        <span
          className={`font-display tracking-tight ${big ? 'text-4xl' : 'text-[28px]'} ${light ? '' : 'text-ink'}`}
        >
          {light
            ? 'Clicker'.split('').map((c, i) => (
                <span key={i} style={{ color: KEY_HUES[i % 4] }}>
                  {c}
                </span>
              ))
            : 'Clicker'}
        </span>
        <span className="mt-1 flex h-1 w-full overflow-hidden rounded-full" aria-hidden="true">
          {KEY_HUES.map((c) => (
            <span key={c} className="flex-1" style={{ background: c }} />
          ))}
        </span>
        <span
          className={`mt-1 text-[11px] whitespace-nowrap ${light ? 'text-lilac-soft' : 'text-ink-soft'}`}
          dir="auto"
        >
          {tagline}
        </span>
      </span>
    </span>
  );
}
