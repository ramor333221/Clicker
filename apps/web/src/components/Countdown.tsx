import { useScreenText } from '@/lib/screen-text';

/** Seconds left as a shrinking ring. Turns coral in the last five seconds. */
export function Countdown({
  msLeft,
  totalSec,
  size = 140,
}: {
  msLeft: number;
  totalSec: number;
  /** Pixels, or any CSS length (the projector passes rem so it scales with the screen). */
  size?: number | string;
}) {
  const t = useScreenText();
  const sec = Math.ceil(msLeft / 1000);
  const r = 44;
  const c = 2 * Math.PI * r;
  const frac = totalSec > 0 ? Math.min(1, msLeft / (totalSec * 1000)) : 0;
  const color = sec <= 5 ? '#FF7A6B' : '#FFC94D';
  return (
    <div
      className="relative"
      style={{ width: size, height: size }}
      role="timer"
      aria-label={t.seconds(sec)}
    >
      <svg
        viewBox="0 0 100 100"
        className="-rotate-90"
        width={size}
        height={size}
        aria-hidden="true"
      >
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          style={{ transition: 'stroke-dashoffset 0.25s linear' }}
        />
      </svg>
      <span
        className="font-display absolute inset-0 flex items-center justify-center text-white"
        style={{ fontSize: typeof size === 'number' ? size * 0.36 : `calc(${size} * 0.36)` }}
      >
        {sec}
      </span>
    </div>
  );
}
