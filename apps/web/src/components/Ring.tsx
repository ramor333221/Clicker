/** A round progress stat: `value` out of `max`, with a label underneath. */
export function Ring({
  value,
  max,
  label,
  color = '#3DDBB0',
  size = 120,
  dark = false,
}: {
  value: number;
  max: number;
  label: string;
  color?: string;
  size?: number;
  dark?: boolean;
}) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const frac = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg
          viewBox="0 0 100 100"
          className="-rotate-90"
          width={size}
          height={size}
          aria-hidden="true"
        >
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={dark ? 'rgba(255,255,255,0.12)' : '#EEEAFB'}
            strokeWidth="10"
          />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - frac)}
            style={{ transition: 'stroke-dashoffset 0.6s ease' }}
          />
        </svg>
        <span
          className={`font-display absolute inset-0 flex items-center justify-center text-3xl ${dark ? 'text-white' : 'text-ink'}`}
        >
          {value}
        </span>
      </div>
      <span className={`text-sm ${dark ? 'text-lilac-soft' : 'text-ink-soft'}`}>{label}</span>
    </div>
  );
}
