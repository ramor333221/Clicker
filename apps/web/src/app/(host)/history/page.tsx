'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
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
        <p className="mt-1 text-ink-soft">כל המשחקים שהופעלו, והתוצאות שלהם.</p>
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
              <li key={g.id}>
                <Link
                  href={g.status === 'ENDED' ? `/history/${g.id}` : `/games/${g.id}`}
                  className="flex flex-wrap items-center gap-4 rounded-3xl px-5 py-4 transition hover:bg-mist"
                >
                  <span className="font-display flex-1 text-lg">{g.title}</span>
                  <ModePill mode={g.mode} />
                  <span className="text-sm text-ink-soft">{g.participants} משתתפים</span>
                  <span className="text-sm text-ink-soft">{fmt.format(new Date(g.createdAt))}</span>
                  <StatusPill status={g.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
