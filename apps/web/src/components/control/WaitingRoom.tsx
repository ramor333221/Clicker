'use client';

import { AddPlayerButton } from '@/components/AddPlayer';
import { askText, tell } from '@/components/Dialog';
import { PlayName } from '@/components/PlayName';
import { QuestionOrderPanel } from '@/components/QuestionOrderPanel';
import { Bump } from '@/components/ScreenFx';
import { api } from '@/lib/api';
import type { GameSnapshot } from '@/lib/types';
import { addPlayer } from './PlayersPanel';

/**
 * Before the first question, side by side: everyone who joined so far, and the order of the
 * questions. Only these two lists scroll.
 */
export function WaitingRoom({ game, open }: { game: GameSnapshot; open: boolean }) {
  const players = game.lobby ?? [];
  return (
    <div
      className={`grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-rows-[minmax(0,1fr)] ${game.questionCount > 1 ? 'lg:grid-cols-2' : ''}`}
    >
      <section aria-labelledby="joined" className="flex min-h-0 min-w-0 flex-col gap-2">
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <h2 id="joined" className="font-display flex-1 text-lg">
            הצטרפו למשחק: <Bump value={players.filter((p) => p.onCall).length} />
          </h2>
          <AddPlayerButton gameId={game.id} className={addPlayer} />
        </div>
        {players.length === 0 ? (
          <div className="flex min-h-24 flex-1 flex-col items-center justify-center gap-3 rounded-[28px] bg-mist text-center text-ink-soft">
            {open ? (
              <>
                <span className="relative flex h-5 w-5">
                  <span className="animate-ping-soft absolute inset-0 rounded-full bg-violet" />
                  <span className="relative h-5 w-5 rounded-full bg-violet" />
                </span>
                ממתינים למתקשר הראשון…
              </>
            ) : (
              'אפשר יהיה להצטרף אחרי האישור'
            )}
          </div>
        ) : (
          <ul className="flex max-h-96 min-h-0 flex-1 flex-col gap-2 overflow-y-auto rounded-[28px] bg-mist p-2 [&>*]:shrink-0 lg:max-h-none">
            {players.map((p, i) => (
              <li
                key={p.participantId}
                className={`animate-rise-in flex items-center gap-2 rounded-full py-1.5 ps-1.5 pe-3 ${p.onCall ? 'bg-white shadow-[0_2px_10px_rgba(75,50,184,0.08)]' : 'border-2 border-dashed border-lilac-line bg-transparent'}`}
                title={p.onCall ? undefined : 'נוסף/ה ידנית, עוד לא התקשר/ה'}
              >
                <span
                  className="font-display flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm text-midnight"
                  style={{ background: ['#6C8CFF', '#FFC94D', '#3DDBB0', '#FF7A6B'][i % 4] }}
                >
                  {i + 1}
                </span>
                <span className={`flex-1 truncate ${p.onCall ? '' : 'text-ink-soft'}`} dir="auto">
                  {p.name}
                </span>
                {!p.onCall && (
                  <span className="shrink-0 rounded-full bg-haze px-2 py-0.5 text-xs text-ink-soft">
                    ⏳ ממתין
                  </span>
                )}
                {p.hasRecording && <PlayName participantId={p.participantId} name={p.name} />}
                <button
                  type="button"
                  onClick={() => void nameCaller(p.participantId, p.name)}
                  title="כתיבת שם"
                  aria-label={`כתיבת שם עבור ${p.name}`}
                  className="-my-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm text-violet hover:bg-mist-2"
                >
                  ✎
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {game.questionCount > 1 && <QuestionOrderPanel gameId={game.id} />}
    </div>
  );
}

/** The host types the name of a caller who is not on the list (it shows as their number). */
async function nameCaller(participantId: string, shown: string) {
  const isNumber = /^[\d\s-]+$/.test(shown);
  const name = await askText({
    title: isNumber ? `מה השם של ${shown}?` : `שינוי השם של ${shown}`,
    message: 'השם יוצג על המסך ובטבלת המובילים, וגם במשחקים הבאים.',
    initial: isNumber ? '' : shown,
    minLength: 1,
    confirmText: 'שמירה',
    tone: 'info',
  });
  if (name === null) return;
  try {
    await api(`/api/callers/${participantId}`, {
      method: 'PATCH',
      body: { displayName: name.trim() },
    });
  } catch (e) {
    await tell({
      title: 'השם לא נשמר',
      message: e instanceof Error ? e.message : String(e),
      tone: 'danger',
    });
  }
}
