'use client';

import { ChartIcon, HelpIcon, TrophyIcon } from '@/components/Icons';
import { StatusPill } from '@/components/ui';
import type { GameSnapshot } from '@/lib/types';

/** Which game this is and what is happening in it now, each under its own small heading. */
export function GameTitle({
  game,
  guide,
}: {
  game: GameSnapshot;
  /** The button that opens the explanations of this step. */
  guide: { open: boolean; toggle: () => void };
}) {
  const quiz = game.mode === 'QUIZ';
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-mist px-3 py-1.5 text-start">
      <span
        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl ${quiz ? 'bg-violet text-white' : 'bg-mint text-midnight'}`}
      >
        {quiz ? <TrophyIcon /> : <ChartIcon />}
      </span>
      <div className="min-w-32 flex-1 basis-32">
        <p className="text-xs text-ink-soft">{quiz ? 'שם החידון' : 'שם הסקר'}</p>
        <h1 className="font-display truncate text-lg leading-tight" title={game.title} dir="auto">
          {game.title}
        </h1>
      </div>
      <button
        type="button"
        aria-expanded={guide.open}
        onClick={guide.toggle}
        className={`flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-bold text-midnight transition ${guide.open ? 'bg-white ring-2 ring-sun' : 'bg-sun hover:brightness-105'}`}
      >
        <HelpIcon className="text-lg" /> הסברים
      </button>
      <div className="flex shrink-0 flex-col items-center gap-0.5">
        <p className="text-xs text-ink-soft">מה קורה עכשיו</p>
        <span role="status">
          <StatusPill status={game.status} />
        </span>
      </div>
    </div>
  );
}
