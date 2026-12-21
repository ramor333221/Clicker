'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AnswerBars } from '@/components/AnswerBars';
import { IntegrityCheck } from '@/components/IntegrityCheck';
import { Leaderboard } from '@/components/Leaderboard';
import { PartRow } from '@/components/Parts';
import { Card, ErrorNote, ModePill, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import type { GameSnapshot, QuestionResult } from '@/lib/types';

export default function GameResultsPage() {
  const { id } = useParams<{ id: string }>();
  const [game, setGame] = useState<GameSnapshot | null>(null);
  const [results, setResults] = useState<QuestionResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [reload, setReload] = useState(0);

  useEffect(() => {
    Promise.all([
      api<GameSnapshot>(`/api/games/${id}`),
      api<QuestionResult[]>(`/api/games/${id}/results`),
    ]).then(
      ([g, r]) => {
        setGame(g);
        setResults(r);
      },
      (e: Error) => setError(e.message),
    );
  }, [id, reload]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!game || !results) return <Spinner />;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/history"
        className="inline-flex min-h-11 items-center text-ink-soft hover:text-violet"
      >
        → היסטוריה
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-4xl">{game.title}</h1>
        {game.trialUntil && (
          <span className="rounded-full bg-sun/60 px-3 py-0.5 text-sm">
            משחק ניסיון · נמחק אחרי 24 שעות
          </span>
        )}
        <ModePill mode={game.mode} />
        <span className="text-ink-soft">{game.participants} משתתפים</span>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-5">
          {results.map((q) => (
            <div key={q.id} className="flex flex-col gap-2">
              {q.inPart?.first && (
                <PartRow title={q.inPart.title} theme={q.inPart.theme} number={q.inPart.number} />
              )}
              <Card className={q.voided && q.total === 0 ? 'opacity-60' : ''}>
                <div className="mb-4 flex items-start justify-between gap-4">
                  <h2 className="font-display text-xl leading-snug">
                    <span className="text-ink-soft">{q.position}.</span> {q.text}
                    {q.practice && (
                      <span className="ms-2 rounded-full bg-sun/40 px-2.5 py-0.5 align-middle text-xs">
                        ניסיון
                      </span>
                    )}
                    {game.mode === 'QUIZ' && q.correctOption === null && (
                      <span className="ms-2 rounded-full bg-mint/40 px-2.5 py-0.5 align-middle text-xs">
                        סקר
                      </span>
                    )}
                  </h2>
                  <div className="flex shrink-0 flex-col items-end gap-1 text-sm text-ink-soft">
                    <span>{q.total} ענו</span>
                    {q.avgAnswerMs !== null && (
                      <span>ממוצע {(q.avgAnswerMs / 1000).toFixed(1)} שנ׳</span>
                    )}
                    {q.voided && (
                      <span className="rounded-full bg-coral/30 px-2.5 py-0.5 text-danger">
                        בוטלה
                      </span>
                    )}
                  </div>
                </div>
                <AnswerBars
                  options={q.options}
                  counts={q.counts}
                  correctOption={q.correctOption}
                  showCorrect={game.mode === 'QUIZ'}
                />
              </Card>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-6 self-start">
          {game.mode === 'QUIZ' && (
            <Card>
              <h2 className="font-display mb-3 text-lg">דירוג סופי</h2>
              <Leaderboard rows={game.leaderboard} limit={10} playable />
            </Card>
          )}
          {game.mode === 'QUIZ' && (
            <IntegrityCheck gameId={game.id} onRepaired={() => setReload((n) => n + 1)} />
          )}
        </div>
      </div>
    </div>
  );
}
