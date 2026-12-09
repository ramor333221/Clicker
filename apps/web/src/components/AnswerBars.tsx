import { KEY_COLORS } from '@/lib/config';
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
}: {
  options: string[];
  counts: Record<string, number>;
  correctOption: number | null;
  showCorrect: boolean;
  dark?: boolean;
}) {
  const total = options.reduce((a, _, i) => a + (counts[String(i + 1)] ?? 0), 0);
  const max = Math.max(1, ...options.map((_, i) => counts[String(i + 1)] ?? 0));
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
            className={`flex items-center gap-3 transition-opacity ${faded ? 'opacity-40' : ''}`}
          >
            <KeyBadge n={i + 1} />
            <div className="flex-1">
              <div
                className={`mb-1 flex justify-between text-lg ${dark ? 'text-white' : 'text-ink'}`}
              >
                <span className="flex items-center gap-2">
                  {label}
                  {correct && (
                    <span className="rounded-full bg-mint px-2.5 py-0.5 text-sm text-midnight">
                      ✓ נכונה
                    </span>
                  )}
                </span>
                <span className="font-display">
                  {n} <span className={dark ? 'text-lilac-soft' : 'text-ink-soft'}>· {pct}%</span>
                </span>
              </div>
              <div
                className={`h-4 overflow-hidden rounded-full ${dark ? 'bg-white/10' : 'bg-mist-2'}`}
              >
                <div
                  className="h-full origin-right rounded-full"
                  style={{
                    width: `${(100 * n) / max}%`,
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
