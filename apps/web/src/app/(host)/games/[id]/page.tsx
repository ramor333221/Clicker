'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AnswerBars } from '@/components/AnswerBars';
import { Countdown } from '@/components/Countdown';
import { Leaderboard } from '@/components/Leaderboard';
import { Ring } from '@/components/Ring';
import {
  Button,
  ButtonLink,
  Card,
  ErrorNote,
  ModePill,
  Spinner,
  StatusPill,
} from '@/components/ui';
import { formatPin } from '@/lib/config';
import { useGame } from '@/lib/use-game';

export default function GameControlPage() {
  const { id } = useParams<{ id: string }>();
  const { game, error, connected, msLeft, act, busy } = useGame(id);

  if (!game) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  const { status, question: q, mode } = game;
  const isLast = q !== null && q.position >= game.questionCount;
  const canReveal = mode === 'QUIZ' && status === 'QUESTION_CLOSED' && !game.answerRevealed;

  function confirmThen(text: string, run: () => void) {
    if (confirm(text)) run();
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="font-display text-3xl">{game.title}</h1>
            <ModePill mode={mode} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-ink-soft">
            <StatusPill status={status} />
            {status !== 'ENDED' && (
              <span>
                קוד משחק{' '}
                <span className="font-display text-xl tracking-wider text-ink" dir="ltr">
                  {formatPin(game.pin)}
                </span>
              </span>
            )}
            <span
              className="flex items-center gap-1.5 text-sm"
              title={connected ? 'מחובר בזמן אמת' : 'מתחבר מחדש…'}
            >
              <span className={`h-2 w-2 rounded-full ${connected ? 'bg-mint' : 'bg-coral'}`} />
              {connected ? 'חי' : 'מתחבר…'}
            </span>
          </div>
        </div>
        {status !== 'ENDED' && (
          <ButtonLink newTab href={`/screen/${game.id}`} tone="ghost">
            ⧉ מסך להקרנה
          </ButtonLink>
        )}
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        {/* Main stage */}
        <Card className="flex min-h-[420px] flex-col gap-6 p-8">
          {status === 'LOBBY' && (
            <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
              <p className="font-display text-2xl">ממתינים למשתתפים</p>
              <p className="text-ink-soft">
                המשתתפים מתקשרים ומקישים את הקוד{' '}
                <span className="font-display text-ink" dir="ltr">
                  {formatPin(game.pin)}
                </span>
                . כשכולם בפנים, פתחו את השאלה הראשונה.
              </p>
              <Button tone="sun" big disabled={busy} onClick={() => act('OPEN_NEXT')}>
                ▶ פתיחת שאלה 1
              </Button>
              {game.questionCount > 1 && (
                <JumpTo count={game.questionCount} busy={busy} onOpen={(n) => act('OPEN_AT', n)} />
              )}
            </div>
          )}

          {status === 'ENDED' && (
            <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
              <p className="font-display text-3xl">המשחק הסתיים</p>
              <p className="text-ink-soft">{game.participants} משתתפים</p>
              {mode === 'QUIZ' && game.leaderboard.length > 0 && (
                <div className="w-full max-w-sm text-right">
                  <Leaderboard rows={game.leaderboard} limit={3} playable />
                </div>
              )}
              <ButtonLink href={`/history/${game.id}`} tone="primary" big>
                לתוצאות המלאות
              </ButtonLink>
            </div>
          )}

          {q && status !== 'LOBBY' && status !== 'ENDED' && (
            <>
              <div className="flex items-start justify-between gap-6">
                <div>
                  <p className="text-sm text-ink-soft">
                    שאלה {q.position} מתוך {game.questionCount}
                  </p>
                  <h2 className="font-display mt-1 text-2xl leading-snug">{q.text}</h2>
                </div>
                {msLeft !== null && (
                  <div className="rounded-full bg-midnight p-2">
                    <Countdown msLeft={msLeft} totalSec={q.timeLimitSec} size={96} />
                  </div>
                )}
              </div>
              <AnswerBars
                options={q.options}
                counts={game.answerCounts}
                correctOption={q.correctOption}
                showCorrect={mode === 'QUIZ'}
              />
              {status === 'QUESTION_CLOSED' && game.answerRevealed && (
                <p className="rounded-full bg-mint/30 px-4 py-2 text-center text-sm">
                  התשובה הנכונה מוצגת במסך ההקרנה
                </p>
              )}
            </>
          )}

          {/* Controls */}
          {status !== 'LOBBY' && status !== 'ENDED' && (
            <div className="mt-auto flex flex-wrap items-center gap-3 border-t-2 border-mist-2 pt-5">
              {status === 'QUESTION_OPEN' && (
                <Button tone="sun" disabled={busy} onClick={() => act('CLOSE')}>
                  ■ סגירת השאלה עכשיו
                </Button>
              )}
              {canReveal && (
                <Button tone="mint" disabled={busy} onClick={() => act('REVEAL')}>
                  ✓ הצגת התשובה הנכונה
                </Button>
              )}
              {status === 'QUESTION_CLOSED' &&
                (isLast ? (
                  <Button tone="primary" disabled={busy} onClick={() => act('END')}>
                    סיום והצגת המנצחים
                  </Button>
                ) : (
                  <Button tone="primary" disabled={busy} onClick={() => act('OPEN_NEXT')}>
                    ▶ השאלה הבאה
                  </Button>
                ))}
              {status === 'PAUSED' ? (
                <Button tone="mint" disabled={busy} onClick={() => act('RESUME')}>
                  ▶ המשך
                </Button>
              ) : (
                <Button tone="ghost" disabled={busy} onClick={() => act('PAUSE')}>
                  ❚❚ הפסקה
                </Button>
              )}
              {status === 'QUESTION_CLOSED' && (
                <JumpTo count={game.questionCount} busy={busy} onOpen={(n) => act('OPEN_AT', n)} />
              )}
              <span className="flex-1" />
              {(status === 'QUESTION_OPEN' || status === 'QUESTION_CLOSED') && (
                <Button
                  tone="danger"
                  disabled={busy}
                  onClick={() =>
                    confirmThen('לבטל את השאלה? התשובות אליה לא ייספרו והניקוד יחושב מחדש.', () =>
                      act('VOID'),
                    )
                  }
                >
                  ביטול השאלה
                </Button>
              )}
              <Button
                tone="danger"
                disabled={busy}
                onClick={() => confirmThen('לסיים את המשחק עכשיו?', () => act('END'))}
              >
                סיום המשחק
              </Button>
            </div>
          )}
          {status === 'LOBBY' && (
            <div className="flex justify-end">
              <Button
                tone="danger"
                disabled={busy}
                onClick={() => confirmThen('לבטל את המשחק?', () => act('END'))}
              >
                ביטול המשחק
              </Button>
            </div>
          )}
        </Card>

        {/* Side: stats and leaders */}
        <div className="flex flex-col gap-6">
          <Card className="flex justify-around gap-4">
            <Ring
              value={game.connectedCalls}
              max={Math.max(game.participants, game.connectedCalls, 1)}
              label="על הקו"
              color="#6C8CFF"
              size={104}
            />
            <Ring
              value={game.answered}
              max={Math.max(game.connectedCalls, game.answered, 1)}
              label="ענו"
              color="#3DDBB0"
              size={104}
            />
          </Card>
          {mode === 'QUIZ' && (
            <Card>
              <h2 className="font-display mb-3 text-lg">מובילים</h2>
              <Leaderboard rows={game.leaderboard} limit={10} playable />
            </Card>
          )}
          {game.recentJoins.length > 0 && status === 'LOBBY' && (
            <Card>
              <h2 className="font-display mb-3 text-lg">הצטרפו לאחרונה</h2>
              <ul className="flex flex-wrap gap-2">
                {game.recentJoins.map((n, i) => (
                  <li
                    key={`${n}-${i}`}
                    className="animate-rise-in rounded-full bg-mist px-3 py-1 text-sm"
                    dir="auto"
                  >
                    {n}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Resume from question N: after a restore or a disrupted question, open any question. Callers who
 * already answered it keep their answer; a voided question can be played again.
 */
function JumpTo({
  count,
  busy,
  onOpen,
}: {
  count: number;
  busy: boolean;
  onOpen: (position: number) => void;
}) {
  const [n, setN] = useState(1);
  return (
    <span className="flex items-center gap-2 rounded-full bg-mist px-2 py-1.5">
      <label htmlFor="jump-to" className="ps-2 text-sm text-ink-soft">
        מעבר לשאלה
      </label>
      <select
        id="jump-to"
        value={n}
        onChange={(e) => setN(Number(e.target.value))}
        className="rounded-full border-2 border-lilac-line bg-white px-3 py-1.5"
      >
        {Array.from({ length: count }, (_, i) => (
          <option key={i + 1} value={i + 1}>
            {i + 1}
          </option>
        ))}
      </select>
      <Button
        tone="ghost"
        disabled={busy}
        onClick={() => {
          if (confirm(`לפתוח את שאלה ${n}? מי שכבר ענה עליה לא יישאל שוב.`)) onOpen(n);
        }}
      >
        פתיחה
      </Button>
    </span>
  );
}
