'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { GameSummary } from '@/lib/types';

/**
 * A shortcut back to the game being run: while one of the host's own games is open (waiting or
 * playing), the other dashboard pages show a bar that leads straight back to its control page.
 */
export function ActiveGameBar() {
  const path = usePathname();
  const [games, setGames] = useState<GameSummary[]>([]);
  useEffect(() => {
    let live = true;
    const load = () =>
      api<GameSummary[]>('/api/games').then(
        (all) => live && setGames(all.filter((g) => g.status !== 'ENDED' && !g.owner)),
        () => undefined,
      );
    void load();
    const t = setInterval(load, 20_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [path]);

  // The quizzes page lists the running games itself; a control page keeps its whole screen.
  const shown = path.startsWith('/quizzes') || path.startsWith('/games/') ? [] : games.slice(0, 2);
  if (shown.length === 0) return null;
  return (
    <aside
      aria-label="משחקים פתוחים"
      className="mx-auto flex w-full max-w-6xl flex-wrap gap-2 px-4 pt-4 sm:px-6"
    >
      {shown.map((g) => (
        <Link
          key={g.id}
          href={`/games/${g.id}`}
          className="animate-rise-in flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[28px] bg-midnight py-2 ps-4 pe-2 text-white shadow-[0_8px_24px_rgba(22,15,51,0.25)] transition hover:scale-[1.02]"
        >
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping-soft absolute inset-0 rounded-full bg-coral" />
            <span className="relative h-2.5 w-2.5 rounded-full bg-coral" />
          </span>
          <span className="text-sm text-lilac-soft">
            {g.status === 'LOBBY' ? 'משחק ממתין' : 'משחק פעיל'}:
          </span>
          <span className="font-display">{g.title}</span>
          <span className="rounded-full bg-sun px-4 py-1.5 text-sm font-medium text-midnight">
            חזרה לניהול המשחק ←
          </span>
        </Link>
      ))}
    </aside>
  );
}
