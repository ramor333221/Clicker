'use client';

import { Countdown } from '@/components/Countdown';
import { KeyBadge } from '@/components/KeyBadge';
import { PartRow } from '@/components/Parts';
import { KEY_COLORS } from '@/lib/config';
import type { GameSnapshot } from '@/lib/types';

/** The current question for the host: its clock, how many answered, and each answer's share. */
export function QuestionStage({ game, msLeft }: { game: GameSnapshot; msLeft: number | null }) {
  const q = game.question;
  if (!q) return null;
  const survey = q.correctOption === null;
  const scored = game.mode === 'QUIZ' && !survey;
  const total = q.options.reduce((a, _, i) => a + (game.answerCounts[String(i + 1)] ?? 0), 0);
  const chip = 'rounded-full px-2.5 py-0.5 text-xs text-midnight';
  return (
    <>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          {q.inPart && (
            <PartRow title={q.inPart.title} theme={q.inPart.theme} number={q.inPart.number} />
          )}
          <p className="flex flex-wrap items-center gap-2 text-sm text-ink-soft">
            <span>
              שאלה {q.position} מתוך {game.questionCount}
            </span>
            <span className="rounded-full bg-haze px-3 text-ink">
              ענו <strong className="font-display text-lg">{game.answered}</strong> מתוך{' '}
              <strong className="font-display text-lg">{game.connectedCalls}</strong> שעל הקו
            </span>
            {survey && <span className={`bg-mint ${chip}`}>📊 סקר, בלי נקודות</span>}
            {scored && q.practice && (
              <span className={`bg-sun ${chip}`}>שאלת ניסיון, בלי נקודות</span>
            )}
          </p>
          <h2
            className="font-display mt-1 text-xl leading-snug [@media(min-height:720px)]:text-2xl [@media(min-height:850px)]:text-3xl"
            dir="auto"
          >
            {q.text}
          </h2>
        </div>
        {msLeft !== null && msLeft > 0 ? (
          <div className="shrink-0 rounded-full bg-midnight p-2">
            <Countdown msLeft={msLeft} totalSec={q.timeLimitSec} size={72} />
          </div>
        ) : (
          <span className="shrink-0 rounded-full bg-mist-2 px-4 py-2 text-sm">השאלה סגורה</span>
        )}
      </div>

      <ul className="grid max-h-[28rem] flex-1 grid-cols-1 gap-2 sm:auto-rows-fr sm:grid-cols-2 [@media(min-height:720px)]:gap-3">
        {q.options.map((label, i) => {
          const n = game.answerCounts[String(i + 1)] ?? 0;
          const pct = total ? Math.round((100 * n) / total) : 0;
          const right = scored && q.correctOption === i + 1;
          return (
            <li
              key={i}
              className={`flex min-w-0 items-center gap-3 rounded-3xl px-3 py-2 [@media(min-height:850px)]:text-xl ${right ? 'bg-mint/20 ring-2 ring-mint' : 'bg-mist'}`}
            >
              <KeyBadge n={i + 1} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="line-clamp-2 min-w-0" dir="auto" title={label}>
                    {right && <span className="sr-only">התשובה הנכונה: </span>}
                    {label}
                    {right && (
                      <span className="ms-2 rounded-full bg-mint px-2 py-0.5 text-xs whitespace-nowrap text-midnight">
                        ✓ נכונה
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-sm text-ink-soft">
                    <span className="font-display text-xl text-ink">{pct}%</span> ({n})
                  </span>
                </div>
                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white">
                  <div
                    className="h-full rounded-full transition-[width] duration-500"
                    style={{ width: `${pct}%`, background: KEY_COLORS[i] }}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
