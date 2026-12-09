import { KEY_COLORS } from '@/lib/config';

/** A round phone key in its answer colour. */
export function KeyBadge({ n, size = 'md' }: { n: number; size?: 'sm' | 'md' | 'lg' }) {
  const s =
    size === 'sm'
      ? 'h-8 w-8 text-base'
      : size === 'lg'
        ? 'h-16 w-16 text-3xl'
        : 'h-11 w-11 text-xl';
  return (
    <span
      className={`font-display inline-flex shrink-0 items-center justify-center rounded-full text-midnight shadow-[0_4px_0_rgba(22,15,51,0.25)] ${s}`}
      style={{ background: KEY_COLORS[(n - 1) % 4] }}
    >
      {n}
    </span>
  );
}
