'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApprovalNotice, approvalLabel, isPlayable } from '@/components/Approval';
import { Controls } from '@/components/control/Controls';
import { GameTitle } from '@/components/control/GameTitle';
import { GuidePanel } from '@/components/control/GuidePanel';
import { PlayersPanel } from '@/components/control/PlayersPanel';
import { QuestionStage } from '@/components/control/QuestionStage';
import { ScreenPanel } from '@/components/control/ScreenPanel';
import { WaitingRoom } from '@/components/control/WaitingRoom';
import { DeleteGameButton } from '@/components/DeleteGame';
import { ask } from '@/components/Dialog';
import { Leaderboard } from '@/components/Leaderboard';
import { useScreenSounds } from '@/components/ScreenFx';
import { TopBar } from '@/components/TopBar';
import { TrialButton, TrialNotice } from '@/components/Trial';
import { ButtonLink, Card, ErrorNote, Spinner } from '@/components/ui';
import { formatPin } from '@/lib/config';
import { useDialNumber } from '@/lib/public-info';
import { useGame } from '@/lib/use-game';

/**
 * Running a game, on exactly one screen (wide screens): the game and its buttons on one side, the
 * participants' screen and the players on the other. Only lists scroll.
 */
export default function GameControlPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { game, error, connected, msLeft, trialLeft, act, reload, busy } = useGame(id);
  const dial = useDialNumber();
  // The game's sounds play here, on the host's computer (connected to the room's speakers).
  useScreenSounds(game, msLeft);

  const [explain, setExplain] = useState(false);
  const guide = { open: explain, toggle: () => setExplain((o) => !o) };

  // A trial is for learning: when one starts, it says that there are explanations.
  const told = useRef('');
  const starting = game?.trialUntil && game.status === 'LOBBY' ? game.id : null;
  useEffect(() => {
    if (!starting || told.current === starting) return;
    told.current = starting;
    void ask({
      title: 'יש הסברים לכל שלב',
      message:
        'זה משחק ניסיון, כדי ללמוד איך מפעילים. ההסברים יופיעו ליד המשחק: מה עושים עכשיו, ומה עושה כל כפתור. אפשר לפתוח ולסגור אותם בכפתור הצהוב "הסברים".',
      confirmText: 'להצגת ההסברים',
      cancelText: 'בלי הסברים',
      tone: 'info',
    }).then((yes) => yes && setExplain(true));
  }, [starting]);

  if (!game) {
    return (
      <div className="flex flex-col gap-4">
        <TopBar />
        {error ? <ErrorNote>{error}</ErrorNote> : <Spinner />}
      </div>
    );
  }

  const { status, question: q, mode } = game;
  const lobby = status === 'LOBBY';
  const ended = status === 'ENDED';
  const playable = isPlayable(game);
  const survey = q !== null && q.correctOption === null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 [@media(min-height:720px)]:gap-8">
      <TopBar
        menu={
          <DeleteGameButton
            id={game.id}
            title={game.title}
            running={!ended}
            onDeleted={() => router.push('/history')}
          />
        }
      >
        {/* How to join the game. */}
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1">
          {trialLeft !== null && <TrialNotice game={game} left={trialLeft} />}
          {!ended && (
            <p className="flex flex-wrap items-center gap-x-5 leading-tight">
              {dial && (
                <span>
                  <span className="text-sm text-ink-soft">מחייגים </span>
                  <span className="font-display text-lg" dir="ltr">
                    {dial}
                  </span>
                </span>
              )}
              <span>
                <span className="text-sm text-ink-soft">קוד המשחק </span>
                <span
                  className={`font-display text-xl tracking-wider text-violet ${game.pin ? '' : 'relative top-1.5'}`}
                  dir="ltr"
                >
                  {formatPin(game.pin)}
                </span>
                {!game.pin && <span className="text-sm text-ink-soft"> יוצג אחרי האישור</span>}
              </span>
            </p>
          )}
          <span className="flex items-center gap-1.5 text-sm text-ink-soft">
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-mint' : 'bg-coral'}`} />
            <span className={trialLeft !== null && connected ? 'max-2xl:sr-only' : ''}>
              {connected ? 'מחובר' : 'מתחבר…'}
            </span>
          </span>
          {!ended && playable && !game.trialUntil && approvalLabel(game) && (
            <span className="hidden text-sm text-ink-soft 2xl:inline">{approvalLabel(game)}</span>
          )}
        </div>
      </TopBar>

      {!ended && !playable && <ApprovalNotice game={game} />}
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_350px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(400px,28%)] xl:gap-8">
        {/* The question in a box of its own size, and under it the buttons that run the game. */}
        <div className="flex min-h-0 min-w-0 flex-col justify-center gap-5 [@media(min-height:720px)]:gap-8">
          {lobby && (
            <Card className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col gap-3 sm:!p-5">
              <GameTitle game={game} guide={guide} />
              <WaitingRoom game={game} open={playable} />
            </Card>
          )}
          {!lobby && !ended && (
            <div
              tabIndex={0}
              role="region"
              aria-label="השאלה הנוכחית"
              className={`mx-auto flex min-h-0 w-full max-w-3xl flex-col gap-2 overflow-y-auto rounded-3xl bg-white px-4 py-3 shadow-[0_6px_28px_rgba(75,50,184,0.08)] [@media(min-height:640px)]:gap-4 [@media(min-height:640px)]:p-6 [&>*]:shrink-0 ${survey ? 'ring-2 ring-mint' : ''}`}
            >
              <GameTitle game={game} guide={guide} />
              <QuestionStage game={game} msLeft={msLeft} />
            </div>
          )}
          {ended ? (
            <Card className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 text-center">
              <div className="w-full">
                <GameTitle game={game} guide={guide} />
              </div>
              <p className="font-display text-3xl">
                {game.trialUntil ? 'משחק הניסיון הסתיים' : 'המשחק הסתיים'}
              </p>
              <p className="text-ink-soft">{game.participants} משתתפים</p>
              {mode === 'QUIZ' && game.leaderboard.length > 0 && (
                <div className="w-full max-w-sm text-right">
                  <Leaderboard rows={game.leaderboard} limit={3} playable />
                </div>
              )}
              {game.trialUntil ? (
                <>
                  <p className="text-sm text-ink-soft">התוצאות של משחק ניסיון נשמרות 24 שעות</p>
                  <div className="flex flex-wrap justify-center gap-3">
                    <TrialButton quizId={game.quizId}>עוד משחק ניסיון</TrialButton>
                    <ButtonLink href={`/history/${game.id}`} tone="primary">
                      לתוצאות
                    </ButtonLink>
                    <ButtonLink href={`/quizzes/${game.quizId}`} tone="ghost">
                      חזרה לחידון
                    </ButtonLink>
                  </div>
                </>
              ) : (
                <ButtonLink href={`/history/${game.id}`} tone="primary" big>
                  לתוצאות המלאות
                </ButtonLink>
              )}
            </Card>
          ) : (
            <Controls game={game} playable={playable} busy={busy} act={act} reload={reload} />
          )}
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-4">
          {explain && (
            <GuidePanel game={game} playable={playable} onClose={() => setExplain(false)} />
          )}
          {/* Hidden, not removed, so a chosen tab or an open form is still there afterwards. */}
          <div className={explain ? 'hidden' : 'contents'}>
            <ScreenPanel
              game={game}
              allowed={playable || (ended && game.approval === 'APPROVED')}
              tall={lobby || (ended && mode !== 'QUIZ')}
            />
            {!lobby && (
              <PlayersPanel
                gameId={game.id}
                quiz={mode === 'QUIZ'}
                live={!ended}
                graded={mode === 'QUIZ' && !survey}
                leaderboard={game.leaderboard}
                players={game.players ?? []}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
