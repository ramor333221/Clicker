'use client';

import { ask, askText, tell } from '@/components/Dialog';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { DeleteGameButton } from '@/components/DeleteGame';
import { AddPlayerButton } from '@/components/AddPlayer';
import { ApprovalNotice, approvalLabel, isPlayable } from '@/components/Approval';
import { AnswerBars } from '@/components/AnswerBars';
import { Countdown } from '@/components/Countdown';
import { Leaderboard } from '@/components/Leaderboard';
import { PhoneIcon, UsersIcon } from '@/components/Icons';
import { PartRow, partLook } from '@/components/Parts';
import { PlayName } from '@/components/PlayName';
import { QuestionOrderPanel } from '@/components/QuestionOrderPanel';
import { ScreenPreview } from '@/components/ScreenPreview';
import { Bump, SoundControls, useScreenSounds } from '@/components/ScreenFx';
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
import { useDialNumber } from '@/lib/public-info';
import { api } from '@/lib/api';
import { useGame } from '@/lib/use-game';
import type { GameSnapshot } from '@/lib/types';

export default function GameControlPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { game, error, connected, msLeft, act, busy } = useGame(id);
  const dial = useDialNumber();
  // The game's sounds play here, on the host's computer (connected to the room's speakers).
  useScreenSounds(game, msLeft);
  const [partBusy, setPartBusy] = useState(false);

  if (!game) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  const { status, question: q, mode } = game;
  const isLast = q !== null && q.position >= game.questionCount;
  const scored = mode === 'QUIZ' && q !== null && q.correctOption !== null;
  const practice = scored && q?.practice === true;
  // A survey question (no right answer): shown in mint, like on the projector.
  const survey = q !== null && q.correctOption === null;
  const playable = isPlayable(game);
  // The next part that starts after the question right after this one: "next question" already
  // reaches a part that starts there.
  const nextPart =
    q && status === 'QUESTION_CLOSED'
      ? (game.parts ?? []).find((p) => p.position > q.position + 1)
      : undefined;

  // The question to open next, and the part it starts (if any): its divider is shown first, and
  // stays on the projector until the host goes on to the question.
  const nextPos = status === 'LOBBY' ? 1 : q ? q.position + 1 : 1;
  const partAhead = (game.parts ?? []).find((p) => p.position === nextPos);
  const partUp = !!partAhead && game.partScreen?.number === partAhead.number;
  async function showPart(part: number | null) {
    setPartBusy(true);
    try {
      await api(`/api/games/${game!.id}/part-screen`, {
        method: 'PUT',
        body: { part, seconds: null },
      });
    } catch (e) {
      await tell({
        title: 'המסך לא התעדכן',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    } finally {
      setPartBusy(false);
    }
  }

  function confirmThen(text: string, run: () => void, danger = false) {
    void ask({ title: text, danger, confirmText: 'כן' }).then((ok) => ok && run());
  }

  return (
    <div className="flex flex-col gap-5 lg:flex-1">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl">{game.title}</h1>
            <ModePill mode={mode} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-ink-soft">
            <span role="status">
              <StatusPill status={status} />
            </span>
            {status !== 'ENDED' && playable && approvalLabel(game) && (
              <span className="rounded-full bg-mint/30 px-3 py-1 text-sm">
                {approvalLabel(game)}
              </span>
            )}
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
        {status !== 'ENDED' && status !== 'LOBBY' && <AddPlayerButton gameId={game.id} />}
        {status !== 'ENDED' && <SoundControls />}
        {status !== 'ENDED' && <ScreenLangPicker gameId={game.id} lang={game.screenLang ?? 'he'} />}
        {status !== 'ENDED' && (
          <ButtonLink newTab href={`/screen/${game.id}`} tone="ghost">
            ⧉ מסך להקרנה
          </ButtonLink>
        )}
        <DeleteGameButton
          id={game.id}
          title={game.title}
          running={status !== 'ENDED'}
          onDeleted={() => router.push('/history')}
        />
      </div>

      {status !== 'ENDED' && !playable && <ApprovalNotice game={game} />}

      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid grid-cols-1 gap-5 lg:min-h-[34rem] lg:flex-1 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(420px,34%)]">
        {/* Main stage */}
        <Card
          className={`flex min-h-0 min-w-0 flex-col ${status === 'LOBBY' ? 'gap-3 p-4 sm:p-5' : 'gap-5 p-4 sm:p-7'} ${q && survey && status !== 'LOBBY' && status !== 'ENDED' ? 'ring-4 ring-mint/50' : ''}`}
        >
          {/* The waiting room fills the card itself: its lists scroll, its start button stays. */}
          {status === 'LOBBY' && (
            <Lobby
              gameId={game.id}
              pin={game.pin}
              dial={dial}
              players={game.lobby ?? []}
              connected={game.connectedCalls}
              playable={playable}
              busy={busy}
              questionCount={game.questionCount}
              parts={game.parts ?? []}
              onStart={() => act('OPEN_NEXT')}
              onOpenAt={(n) => act('OPEN_AT', n)}
              partAhead={partAhead}
              partUp={partUp}
              partBusy={partBusy}
              onShowPart={(n) => void showPart(n)}
              onCancel={() => confirmThen('לבטל את המשחק?', () => act('END'), true)}
            />
          )}

          {/* The middle scrolls if it must; the buttons below always stay in view. */}
          {status !== 'LOBBY' && (
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pe-1 [&>*]:shrink-0">
              {status === 'ENDED' && (
                <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
                  <p className="font-display text-3xl">המשחק הסתיים</p>
                  <p className="text-ink-soft">{game.participants} משתתפים</p>
                  {mode === 'QUIZ' && game.leaderboard.length > 0 && (
                    <div className="w-full max-w-sm text-right">
                      <Leaderboard rows={game.leaderboard} limit={3} playable />
                    </div>
                  )}
                  {mode === 'QUIZ' && <BoardPicker gameId={game.id} board={game.screenBoard} />}
                  <ButtonLink href={`/history/${game.id}`} tone="primary" big>
                    לתוצאות המלאות
                  </ButtonLink>
                </div>
              )}

              {q && status !== 'ENDED' && (
                <>
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 sm:flex-nowrap">
                    <div className="min-w-0">
                      {q.inPart && (
                        <PartRow
                          title={q.inPart.title}
                          theme={q.inPart.theme}
                          number={q.inPart.number}
                        />
                      )}
                      <p className="flex items-center gap-2 text-sm text-ink-soft">
                        {survey && (
                          <span className="rounded-full bg-mint px-2.5 py-0.5 text-xs text-midnight">
                            📊 סקר
                          </span>
                        )}
                        {q.practice ? 'שאלת ניסיון · ' : ''}שאלה {q.position} מתוך{' '}
                        {game.questionCount}
                      </p>
                      <h2 className="font-display mt-1 text-2xl leading-snug">{q.text}</h2>
                    </div>
                    {msLeft !== null && (
                      <div className="rounded-full bg-midnight p-2">
                        <Countdown msLeft={msLeft} totalSec={q.timeLimitSec} size={64} />
                      </div>
                    )}
                  </div>
                  <AnswerBars
                    options={q.options}
                    counts={game.answerCounts}
                    correctOption={q.correctOption}
                    showCorrect={scored}
                  />
                  {scored && q.correctOption !== null && (
                    <CorrectAnswerFix
                      gameId={game.id}
                      questionId={q.id}
                      options={q.options}
                      correct={q.correctOption}
                    />
                  )}
                  {practice && (
                    <p className="rounded-full bg-sun/30 px-4 py-2 text-center text-sm">
                      שאלת ניסיון: המתקשרים שומעים אם צדקו, בלי נקודות
                    </p>
                  )}
                  {mode === 'QUIZ' && !scored && (
                    <p className="rounded-full bg-mint/30 px-4 py-2 text-center text-sm">
                      שאלת סקר: ההצבעות נספרות, בלי נקודות
                    </p>
                  )}
                  {status === 'QUESTION_CLOSED' && (
                    <p className="rounded-full bg-mint/30 px-4 py-2 text-center text-sm">
                      {scored
                        ? 'התשובה הנכונה והאחוזים מוצגים עכשיו במסך ההקרנה'
                        : 'האחוזים מוצגים עכשיו במסך ההקרנה'}
                    </p>
                  )}
                </>
              )}

              {mode === 'QUIZ' && status !== 'ENDED' && (
                <BoardPicker gameId={game.id} board={game.screenBoard} />
              )}
            </div>
          )}

          {/* Controls */}
          {status !== 'LOBBY' && status !== 'ENDED' && (
            <div className="flex shrink-0 flex-wrap items-center gap-3 border-t-2 border-mist-2 pt-4">
              {status === 'QUESTION_OPEN' && (
                <Button tone="sun" disabled={busy} onClick={() => act('CLOSE')}>
                  ■ סגירת השאלה עכשיו
                </Button>
              )}
              {status === 'QUESTION_CLOSED' &&
                (isLast ? (
                  <Button tone="primary" disabled={busy} onClick={() => act('END')}>
                    סיום והצגת המנצחים
                  </Button>
                ) : partAhead && !partUp ? (
                  <>
                    <Button
                      tone="primary"
                      disabled={busy || partBusy}
                      onClick={() => void showPart(partAhead.number)}
                    >
                      ▶ מסך חלק {partAhead.number}
                    </Button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act('OPEN_NEXT')}
                      className="min-h-11 text-sm text-ink-soft underline underline-offset-4 hover:text-violet disabled:opacity-50"
                    >
                      ישר לשאלה, בלי מסך החלק
                    </button>
                  </>
                ) : (
                  <Button tone="primary" disabled={busy} onClick={() => act('OPEN_NEXT')}>
                    {partUp ? `▶ לשאלה הבאה (הראשונה בחלק ${partAhead!.number})` : '▶ השאלה הבאה'}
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
              {nextPart && (
                <Button
                  tone="ghost"
                  disabled={busy}
                  onClick={() =>
                    void ask({
                      title: `לדלג לחלק ${nextPart.number}?`,
                      message: `שאר השאלות בחלק הזה לא יישאלו, ותיפתח שאלה ${nextPart.position}: הראשונה ב"${nextPart.title}".`,
                      confirmText: 'דילוג',
                    }).then((ok) => {
                      if (ok) void act('OPEN_AT', nextPart.position);
                    })
                  }
                >
                  <span className="flex items-center gap-2">
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-lg text-xs"
                      style={{
                        background: partLook(nextPart.theme).color,
                        color: partLook(nextPart.theme).ink,
                      }}
                      aria-hidden="true"
                    >
                      {partLook(nextPart.theme).emblem}
                    </span>
                    ⏭ דילוג לחלק {nextPart.number}
                  </span>
                </Button>
              )}
              {status === 'QUESTION_CLOSED' && (
                <JumpTo
                  count={game.questionCount}
                  parts={game.parts ?? []}
                  busy={busy}
                  onOpen={(n) => act('OPEN_AT', n)}
                />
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
                onClick={() => confirmThen('לסיים את המשחק עכשיו?', () => act('END'), true)}
              >
                סיום המשחק
              </Button>
            </div>
          )}
        </Card>

        {/* Side: what the room sees, the counts, and the leaders (which scroll in their box). */}
        <div className="flex min-h-0 flex-col gap-4">
          <ScreenPreview gameId={game.id} />
          {/* The counts: small, so the leaders below keep their room. */}
          <div className="flex shrink-0 flex-wrap gap-3">
            <span className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 shadow-[0_4px_16px_rgba(75,50,184,0.06)]">
              <PhoneIcon className="text-key1" />
              <Bump value={game.connectedCalls} className="font-display text-2xl" />
              <span className="text-sm text-ink-soft">על הקו</span>
            </span>
            <span className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 shadow-[0_4px_16px_rgba(75,50,184,0.06)]">
              <span className="h-2.5 w-2.5 rounded-full bg-mint" />
              <Bump value={game.answered} className="font-display text-2xl" />
              <span className="text-sm text-ink-soft">ענו</span>
              {game.connectedCalls > 0 && (
                <span className="text-xs text-ink-soft">
                  ({Math.round((100 * game.answered) / game.connectedCalls)}%)
                </span>
              )}
            </span>
          </div>
          {status !== 'LOBBY' && (
            <SidePanel
              quiz={mode === 'QUIZ'}
              live={status !== 'ENDED'}
              graded={scored}
              leaderboard={game.leaderboard}
              players={game.players ?? []}
            />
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
  parts,
  busy,
  onOpen,
}: {
  count: number;
  parts: NonNullable<GameSnapshot['parts']>;
  busy: boolean;
  onOpen: (position: number) => void;
}) {
  const [n, setN] = useState(1);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2 rounded-[28px] bg-mist px-2 py-1.5">
      <label htmlFor="jump-to" className="ps-2 text-sm text-ink-soft">
        מעבר לשאלה
      </label>
      <select
        id="jump-to"
        value={n}
        onChange={(e) => setN(Number(e.target.value))}
        className="min-h-11 max-w-[14rem] min-w-0 truncate rounded-full border-2 border-lilac-line bg-white px-3 py-1.5"
      >
        {Array.from({ length: count }, (_, i) => {
          const p = parts.find((x) => x.position === i + 1);
          return (
            <option key={i + 1} value={i + 1}>
              {p
                ? `${i + 1} · חלק ${p.number}: ${p.title.replace(/\s+/g, ' ').slice(0, 24)}`
                : i + 1}
            </option>
          );
        })}
      </select>
      <Button
        tone="ghost"
        disabled={busy}
        onClick={() => {
          void ask({
            title: `לפתוח את שאלה ${n}?`,
            message: 'מי שכבר ענה עליה לא יישאל שוב.',
            confirmText: 'פתיחה',
          }).then((ok) => ok && onOpen(n));
        }}
      >
        פתיחה
      </Button>
    </span>
  );
}

/**
 * The waiting room before the first question: how to join (number and code), everyone who joined
 * so far with their recorded name, and the start button.
 */
function Lobby({
  gameId,
  pin,
  dial,
  players,
  connected,
  playable,
  busy,
  questionCount,
  parts,
  onStart,
  onOpenAt,
  partAhead,
  partUp,
  partBusy,
  onShowPart,
  onCancel,
}: {
  gameId: string;
  pin: string;
  dial: string | null;
  players: { participantId: string; name: string; onCall: boolean; hasRecording: boolean }[];
  connected: number;
  playable: boolean;
  busy: boolean;
  questionCount: number;
  parts: NonNullable<GameSnapshot['parts']>;
  onStart: () => void;
  onOpenAt: (n: number) => void;
  /** The part question 1 starts, if any: its divider goes on the projector first. */
  partAhead: NonNullable<GameSnapshot['parts']>[number] | undefined;
  partUp: boolean;
  partBusy: boolean;
  onShowPart: (n: number) => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* The lists scroll; the start buttons stay in view. */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pe-1 [&>*]:shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[28px] bg-mist px-5 py-3">
          <div className="flex flex-col gap-1">
            <span className="font-display text-2xl">חדר ההמתנה</span>
            <span className="text-ink-soft">
              {dial ? (
                <>
                  חייגו ל־
                  <span className="font-display text-ink" dir="ltr">
                    {dial}
                  </span>{' '}
                  והקישו
                </>
              ) : (
                'המשתתפים מקישים'
              )}{' '}
              <span className="font-display text-lg tracking-wider text-violet" dir="ltr">
                {formatPin(pin)}
              </span>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <AddPlayerButton gameId={gameId} />
            <span className="flex items-center gap-2">
              <UsersIcon className="text-2xl text-violet" />
              <Bump
                value={players.filter((p) => p.onCall).length}
                className="font-display text-2xl"
              />
              <span className="text-ink-soft">הצטרפו</span>
            </span>
            <span className="flex items-center gap-2">
              <PhoneIcon className="text-xl text-mint" />
              <Bump value={connected} className="font-display text-xl" />
              <span className="text-sm text-ink-soft">על הקו</span>
            </span>
          </div>
        </div>

        {players.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-8 text-center text-ink-soft">
            <span className="relative flex h-5 w-5">
              <span className="animate-ping-soft absolute inset-0 rounded-full bg-violet" />
              <span className="relative h-5 w-5 rounded-full bg-violet" />
            </span>
            ממתינים למתקשר הראשון…
          </div>
        ) : (
          <ul className="grid max-h-72 grid-cols-1 gap-2 min-[480px]:grid-cols-2 overflow-y-auto pe-1 sm:grid-cols-3">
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

        {questionCount > 1 && <QuestionOrderPanel gameId={gameId} />}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3 border-t-2 border-mist-2 pt-4">
        {partAhead && !partUp ? (
          <>
            <Button
              tone="primary"
              disabled={busy || partBusy || !playable}
              onClick={() => onShowPart(partAhead.number)}
            >
              ▶ מסך חלק {partAhead.number}
            </Button>
            <button
              type="button"
              disabled={busy || !playable}
              onClick={onStart}
              className="min-h-11 text-sm text-ink-soft underline underline-offset-4 hover:text-violet disabled:opacity-50"
            >
              ישר לשאלה 1, בלי מסך החלק
            </button>
          </>
        ) : (
          <Button tone="primary" disabled={busy || !playable} onClick={onStart}>
            ▶ פתיחת שאלה 1
          </Button>
        )}
        {playable && questionCount > 1 && (
          <JumpTo count={questionCount} parts={parts} busy={busy} onOpen={onOpenAt} />
        )}
        <span className="flex-1" />
        <Button tone="danger" disabled={busy} onClick={onCancel}>
          ביטול המשחק
        </Button>
      </div>
    </div>
  );
}

type Tab = 'leaders' | 'players';
type Player = NonNullable<GameSnapshot['players']>[number];
type Show = 'all' | 'right' | 'wrong' | 'answered' | 'waiting';

/**
 * Beside the game: the leaders, and everyone on the line with whether they answered the current
 * question (and got it right), and their name to change in place. Both scroll inside their box.
 */
function SidePanel({
  quiz,
  live,
  graded,
  leaderboard,
  players,
}: {
  quiz: boolean;
  live: boolean;
  /** The current question has a right answer. */
  graded: boolean;
  leaderboard: GameSnapshot['leaderboard'];
  players: Player[];
}) {
  const [picked, setPicked] = useState<Tab>(quiz ? 'leaders' : 'players');
  const [filter, setFilter] = useState('');
  const [show, setShow] = useState<Show>('all');
  const tabs: { id: Tab; label: string }[] = [
    ...(quiz ? [{ id: 'leaders' as const, label: 'מובילים' }] : []),
    ...(live ? [{ id: 'players' as const, label: `שחקנים על הקו (${players.length})` }] : []),
  ];
  if (tabs.length === 0) return null;
  const tab = tabs.some((x) => x.id === picked) ? picked : tabs[0]!.id;

  const count = (fn: (p: Player) => boolean) => players.filter(fn).length;
  const tests: Record<Show, (p: Player) => boolean> = {
    all: () => true,
    right: (p) => p.correct === true,
    wrong: (p) => p.correct === false,
    answered: (p) => p.answered === true,
    waiting: (p) => !p.answered,
  };
  const chips: { id: Show; label: string }[] = [
    { id: 'all', label: 'כולם' },
    ...(graded
      ? [
          { id: 'right' as const, label: '✓ צדקו' },
          { id: 'wrong' as const, label: '✗ טעו' },
        ]
      : [{ id: 'answered' as const, label: '✓ ענו' }]),
    { id: 'waiting', label: '… עוד לא ענו' },
  ];
  const current = chips.some((c) => c.id === show) ? show : 'all';
  const f = filter.trim();
  const shown = players
    .filter(tests[current])
    .filter((p) => !f || p.name.includes(f) || p.name.replace(/\D/g, '').includes(f));

  return (
    <Card className="flex min-h-40 flex-1 flex-col">
      <div
        role="group"
        aria-label="מה להציג"
        className="mb-3 flex shrink-0 gap-1 rounded-full bg-mist p-1"
      >
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={tab === x.id}
            onClick={() => setPicked(x.id)}
            className={`min-h-11 flex-1 rounded-full px-3 py-1.5 text-sm transition ${tab === x.id ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
          >
            {x.label}
          </button>
        ))}
      </div>
      {tab === 'leaders' ? (
        <div className="min-h-0 flex-1 overflow-y-auto pe-1">
          <Leaderboard rows={leaderboard} limit={10} playable />
        </div>
      ) : (
        <>
          <div
            className="mb-2 flex shrink-0 flex-wrap gap-1.5"
            role="group"
            aria-label="סינון לפי תשובה"
          >
            {chips.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={current === c.id}
                onClick={() => setShow(c.id)}
                className={`min-h-11 rounded-full px-3 py-1 text-xs transition ${current === c.id ? 'bg-violet text-white' : 'bg-mist text-ink-soft hover:bg-mist-2'}`}
              >
                {c.label} ({count(tests[c.id])})
              </button>
            ))}
          </div>
          {players.length > 6 && (
            <input
              type="search"
              placeholder="חיפוש שחקן"
              aria-label="חיפוש שחקן"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="mb-2 min-h-11 shrink-0 rounded-full border-2 border-lilac-line bg-white px-4 py-1.5 text-sm outline-none focus:border-violet"
            />
          )}
          <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pe-1">
            {players.length === 0 && <li className="text-ink-soft">אין כרגע שחקנים על הקו</li>}
            {players.length > 0 && shown.length === 0 && (
              <li className="text-sm text-ink-soft">אין שחקנים כאלה</li>
            )}
            {shown.map((p) => (
              <PlayerRow key={p.participantId} player={p} quiz={quiz} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/** One player: their answer to the current question, score, and a name to change in place. */
function PlayerRow({ player: p, quiz }: { player: Player; quiz: boolean }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const isNumber = /^[\d\s-]+$/.test(p.name);

  function start() {
    setName(isNumber ? '' : p.name);
    setState('idle');
    setEditing(true);
  }
  async function save() {
    const next = name.trim();
    if (!next || next === p.name) {
      setEditing(false);
      return;
    }
    setState('saving');
    try {
      await api(`/api/callers/${p.participantId}`, {
        method: 'PATCH',
        body: { displayName: next },
      });
      setState('saved');
      setEditing(false);
    } catch {
      setState('error');
    }
  }

  const status =
    p.correct === true
      ? { text: '✓ צדק/ה', cls: 'bg-mint text-midnight' }
      : p.correct === false
        ? { text: '✗ טעה/תה', cls: 'bg-coral/80 text-midnight' }
        : p.answered
          ? { text: '✓ ענה/תה', cls: 'bg-mint/60 text-midnight' }
          : { text: 'עוד לא ענה', cls: 'bg-haze text-ink-soft' };

  return (
    <li className="flex items-center gap-2 rounded-full bg-mist px-3 py-0.5">
      {editing ? (
        <form
          className="flex flex-1 items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <input
            autoFocus
            aria-label={`שם חדש עבור ${p.name}`}
            placeholder={isNumber ? `שם עבור ${p.name}` : 'שם'}
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setEditing(false)}
            className="min-h-11 min-w-0 flex-1 rounded-full border-2 border-violet bg-white px-3 py-0.5 text-sm outline-none"
          />
          <button
            type="submit"
            disabled={state === 'saving'}
            className="min-h-11 rounded-full bg-violet px-3 py-0.5 text-xs text-white disabled:opacity-60"
          >
            שמירה
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            aria-label="ביטול שינוי השם"
            className="h-11 w-11 rounded-full px-1.5 text-sm text-ink-soft hover:bg-mist-2"
          >
            ✕
          </button>
        </form>
      ) : (
        <>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] whitespace-nowrap ${status.cls}`}
          >
            {status.text}
          </span>
          <button
            type="button"
            onClick={start}
            title="לחצו כדי לשנות את השם"
            aria-label={`${p.name}, שינוי השם`}
            className="min-h-11 flex-1 truncate text-start hover:text-violet"
            dir="auto"
          >
            {p.name}
          </button>
          <span role="status" className="text-xs empty:hidden">
            {state === 'saved' && '✓ נשמר'}
            {state === 'error' && <span className="text-danger">לא נשמר</span>}
          </span>
          {quiz && (
            <span className="font-display shrink-0 text-sm text-violet">
              {p.score.toLocaleString('he-IL')}
            </span>
          )}
          {p.hasRecording && <PlayName participantId={p.participantId} name={p.name} />}
          <button
            type="button"
            onClick={start}
            title="שינוי שם"
            aria-label={`שינוי השם של ${p.name}`}
            className="-my-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm text-violet hover:bg-mist-2"
          >
            ✎
          </button>
        </>
      )}
    </li>
  );
}

/**
 * The right answer turned out wrong: the host marks another one. Everyone who answered the
 * question is scored again at once, on the screen too.
 */
function CorrectAnswerFix({
  gameId,
  questionId,
  options,
  correct,
}: {
  gameId: string;
  questionId: string;
  options: string[];
  correct: number;
}) {
  const [busy, setBusy] = useState(false);
  async function choose(option: number) {
    if (option === correct) return;
    const ok = await ask({
      title: `לשנות את התשובה הנכונה ל־${option} (${options[option - 1]})?`,
      message: 'הניקוד של כל מי שענה על השאלה יחושב מחדש, והטבלה תתעדכן מיד.',
      confirmText: 'שינוי',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/api/games/${gameId}/questions/${questionId}/correct`, {
        method: 'PUT',
        body: { option },
      });
    } catch (e) {
      await tell({
        title: 'התשובה לא שונתה',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      role="group"
      aria-label="שינוי התשובה הנכונה"
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <span className="text-ink-soft">התשובה הנכונה:</span>
      {options.map((o, i) => (
        <button
          key={i}
          type="button"
          disabled={busy}
          onClick={() => void choose(i + 1)}
          aria-label={`${i + 1}: ${o}`}
          title={i + 1 === correct ? 'זו התשובה הנכונה' : `לסמן את "${o}" כנכונה`}
          aria-pressed={i + 1 === correct}
          className={`font-display flex h-11 w-11 items-center justify-center rounded-full transition disabled:opacity-60 ${i + 1 === correct ? 'bg-mint text-midnight ring-2 ring-mint/50' : 'bg-mist text-ink-soft hover:bg-mist-2'}`}
        >
          {i + 1}
        </button>
      ))}
      <span className="text-xs text-ink-soft">לחצו על מספר אחר כדי לתקן</span>
    </div>
  );
}

/** The projector's language: the host switches it, and the screen changes at once. */
function ScreenLangPicker({ gameId, lang }: { gameId: string; lang: 'he' | 'en' }) {
  const [busy, setBusy] = useState(false);
  async function choose(next: 'he' | 'en') {
    if (next === lang) return;
    setBusy(true);
    try {
      await api(`/api/games/${gameId}/language`, { method: 'PUT', body: { lang: next } });
    } catch (e) {
      await tell({
        title: 'השפה לא שונתה',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      role="group"
      aria-label="שפת מסך ההקרנה"
      title="שפת מסך ההקרנה"
      className="flex gap-1 rounded-full bg-white p-1 shadow-[0_4px_16px_rgba(75,50,184,0.06)]"
    >
      {(
        [
          ['he', 'עברית'],
          ['en', 'English'],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={lang === v}
          disabled={busy}
          onClick={() => void choose(v)}
          className={`min-h-11 rounded-full px-3 py-1.5 text-sm transition disabled:opacity-60 ${lang === v ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
        >
          {label}
        </button>
      ))}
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

/**
 * What the projector shows: the game itself, the top 10, or everyone (with their scores).
 * Works mid-game and at the end; the projector switches at once.
 */
function BoardPicker({
  gameId,
  board,
}: {
  gameId: string;
  board: 'NONE' | 'TOP10' | 'ALL' | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const current = board ?? 'NONE';
  async function choose(next: 'NONE' | 'TOP10' | 'ALL') {
    setBusy(true);
    try {
      await api(`/api/games/${gameId}/board`, { method: 'PUT', body: { board: next } });
    } catch (e) {
      await tell({
        title: 'המסך לא התעדכן',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  }
  const options: { value: 'NONE' | 'TOP10' | 'ALL'; label: string }[] = [
    { value: 'NONE', label: 'המשחק' },
    { value: 'TOP10', label: '🏆 10 המובילים' },
    { value: 'ALL', label: 'כל המשתתפים' },
  ];
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <span className="text-sm text-ink-soft">במסך ההקרנה:</span>
      <div
        role="group"
        aria-label="מה מוצג במסך"
        className="flex flex-wrap justify-center gap-1 rounded-[28px] bg-mist p-1"
      >
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={current === o.value}
            disabled={busy}
            onClick={() => void choose(o.value)}
            className={`min-h-11 rounded-full px-4 py-2 text-sm transition disabled:opacity-60 ${current === o.value ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
