import { KEY_COLORS } from '@/lib/config';
import { useScreenText } from '@/lib/screen-text';
import { KeyBadge } from './KeyBadge';

/**
 * One bar per option. The correct one is marked only once `showCorrect` is set,
 * so the projector does not give it away early.
 */
export function AnswerBars({
  options,
  counts,
  correctOption,
  showCorrect,
  dark = false,
  big = false,
}: {
  options: string[];
  counts: Record<string, number>;
  correctOption: number | null;
  showCorrect: boolean;
  dark?: boolean;
  /** Projector size: the percentage is the headline. */
  big?: boolean;
}) {
  const t = useScreenText();
  const total = options.reduce((a, _, i) => a + (counts[String(i + 1)] ?? 0), 0);
  return (
    <ul className="flex flex-col gap-3">
      {options.map((label, i) => {
        const n = counts[String(i + 1)] ?? 0;
        const pct = total ? Math.round((100 * n) / total) : 0;
        const correct = showCorrect && correctOption === i + 1;
        const faded = showCorrect && correctOption !== null && !correct;
        return (
          <li
            key={i}
            className={`flex items-center gap-3 ${big ? 'rounded-[28px] px-3 py-1.5' : ''} ${big && correct ? 'correct-glow bg-mint/10' : ''}`}
          >
            <KeyBadge n={i + 1} size={big ? 'lg' : 'md'} />
            <div className="min-w-0 flex-1">
              <div
                className={`mb-1 flex justify-between gap-3 ${big ? 'text-3xl' : 'text-lg'} ${dark ? (faded ? 'text-lilac-soft' : 'text-white') : faded ? 'text-ink-soft' : 'text-ink'}`}
              >
                <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                  {label}
                  {correct && (
                    <span
                      className={`rounded-full bg-mint text-midnight ${big ? 'stamp px-4 py-1 text-xl' : 'px-2.5 py-0.5 text-sm'}`}
                    >
                      {t.correct}
                    </span>
                  )}
                </span>
                <span className="flex items-baseline gap-2">
                  <span className={`font-display ${big ? 'text-4xl' : 'text-2xl'}`}>{pct}%</span>
                  <span className={`text-sm ${dark ? 'text-lilac-soft' : 'text-ink-soft'}`}>
                    ({n})
                  </span>
                </span>
              </div>
              <div
                className={`${big ? 'h-7' : 'h-4'} overflow-hidden rounded-full ${dark ? 'bg-white/10' : 'bg-mist-2'}`}
              >
                <div
                  className={`h-full origin-right rounded-full ${faded ? 'opacity-40' : ''} ${big ? 'bar-grow' : ''}`}
                  style={{
                    animationDelay: big ? `${0.2 + i * 0.12}s` : undefined,
                    width: `${pct}%`,
                    background: KEY_COLORS[i],
                    transition: 'width 0.6s cubic-bezier(0.2,0.8,0.2,1)',
                  }}
                />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
