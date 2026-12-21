'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { TRIAL_MINUTES, TRIAL_PLAYERS } from '@klikerim/contracts';
import { api } from '@/lib/api';
import type { GameSnapshot } from '@/lib/types';
import { tell } from './Dialog';
import { FlaskIcon } from './Icons';

/** 272000 → 4:32 */
export const clock = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Opens a trial game of a quiz and goes to its page. */
export function useTrial() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function start(quizId: string) {
    setBusy(true);
    try {
      const g = await api<{ id: string }>('/api/games', {
        method: 'POST',
        body: { quizId, trial: true },
      });
      router.push(`/games/${g.id}`);
    } catch (e) {
      setBusy(false);
      void tell({
        title: 'משחק הניסיון לא נפתח',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    }
  }
  return { busy, start };
}

/** What a trial is, in one line. */
export const TRIAL_LINE = `${TRIAL_MINUTES} דקות · עד ${TRIAL_PLAYERS} שחקנים · בלי אישור`;

export function TrialButton({
  quizId,
  of,
  className = '',
  children = 'משחק ניסיון',
}: {
  quizId: string;
  /** The quiz's name, for screen readers where there are many such buttons. */
  of?: string;
  className?: string;
  children?: string;
}) {
  const { busy, start } = useTrial();
  return (
    <button
      type="button"
      disabled={busy}
      title={TRIAL_LINE}
      onClick={() => void start(quizId)}
      className={`font-display inline-flex min-h-11 items-center justify-center gap-2 rounded-full border-2 border-violet bg-white px-5 text-violet transition hover:bg-haze disabled:opacity-50 ${className}`}
    >
      <FlaskIcon className="text-lg" />
      {busy ? 'פותחים…' : children}
      {of && <span className="sr-only"> של {of}</span>}
    </button>
  );
}

/** In the top bar of a trial's control page (it takes no height there): that it is one, the time left and how many players are in. */
export function TrialNotice({ game, left }: { game: GameSnapshot; left: number }) {
  return (
    <div
      role="status"
      className="flex shrink-0 items-center gap-x-3 rounded-full bg-sun px-4 py-1 whitespace-nowrap text-midnight xl:gap-x-4 xl:px-5"
    >
      <strong className="font-display flex items-center gap-2 text-lg">
        <FlaskIcon className="text-xl" /> משחק ניסיון
      </strong>
      {/* Not read out every second. */}
      <span aria-live="off">
        <span className="max-xl:sr-only">נשארו </span>
        <span className="font-display inline-block min-w-11 text-xl tabular-nums" dir="ltr">
          {clock(left)}
        </span>
      </span>
      <span>
        {game.participants} מתוך {TRIAL_PLAYERS}
        <span className="max-xl:sr-only"> שחקנים</span>
      </span>
    </div>
  );
}
