'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DeleteGameButton } from '@/components/DeleteGame';
import { Card, ErrorNote, ModePill, Spinner, StatusPill } from '@/components/ui';
import { api } from '@/lib/api';
import type { GameSummary } from '@/lib/types';

const fmt = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium', timeStyle: 'short' });

export default function HistoryPage() {
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<GameSummary[]>('/api/games').then(setGames, (e: Error) => setError(e.message));
  }, []);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-4xl">היסטוריה</h1>
        <p className="mt-1 text-ink-soft">
          כל המשחקים שהופעלו, והתוצאות שלהם. משחק נמחק לבד 30 יום אחרי שהסתיים, ומשחק ניסיון אחרי 24
          שעות.
        </p>
      </div>
      {error && <ErrorNote>{error}</ErrorNote>}
      {!games && !error && <Spinner />}
      {games?.length === 0 && (
        <Card className="py-12 text-center text-ink-soft">עוד לא הופעלו משחקים</Card>
      )}
      {games && games.length > 0 && (
        <Card className="p-3">
          <ul className="flex flex-col">
            {games.map((g) => (
              <li key={g.id} className="flex items-center gap-1">
                <Link
                  href={g.status === 'ENDED' ? `/history/${g.id}` : `/games/${g.id}`}
                  className="flex flex-1 flex-wrap items-center gap-4 rounded-3xl px-5 py-4 transition hover:bg-mist"
                >
                  <span className="flex flex-1 flex-col">
                    <span className="font-display text-lg">{g.title}</span>
                    {g.owner && <span className="text-sm text-ink-soft">{g.owner}</span>}
                  </span>
                  {g.trialUntil && (
                    <span className="rounded-full bg-sun/60 px-3 py-0.5 text-sm">משחק ניסיון</span>
                  )}
                  <ModePill mode={g.mode} />
                  <span className="text-sm text-ink-soft">{g.participants} משתתפים</span>
                  <span className="text-sm text-ink-soft">{fmt.format(new Date(g.createdAt))}</span>
                  <StatusPill status={g.status} />
                </Link>
                <DeleteGameButton
                  compact
                  id={g.id}
                  title={g.title}
                  running={g.status !== 'ENDED'}
                  onDeleted={() => setGames((all) => all?.filter((x) => x.id !== g.id) ?? null)}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
