'use client';

import { useParams, useRouter } from 'next/navigation';
import { ApprovalNotice, approvalLabel, isPlayable } from '@/components/Approval';
import { Controls } from '@/components/control/Controls';
import { PlayersPanel } from '@/components/control/PlayersPanel';
import { QuestionStage } from '@/components/control/QuestionStage';
import { ScreenPanel } from '@/components/control/ScreenPanel';
import { WaitingRoom } from '@/components/control/WaitingRoom';
import { DeleteGameButton } from '@/components/DeleteGame';
import { Leaderboard } from '@/components/Leaderboard';
import { useScreenSounds } from '@/components/ScreenFx';
import { TopBar } from '@/components/TopBar';
import { ButtonLink, Card, ErrorNote, ModePill, Spinner, StatusPill } from '@/components/ui';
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
  const { game, error, connected, msLeft, act, reload, busy } = useGame(id);
  const dial = useDialNumber();
  // The game's sounds play here, on the host's computer (connected to the room's speakers).
  useScreenSounds(game, msLeft);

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
        {/* Which game this is, and how to join it. */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="min-w-0 flex-1 basis-48">
            <div className="flex items-center gap-2">
              <h1 className="font-display truncate text-xl" title={game.title}>
                {game.title}
              </h1>
              <ModePill mode={mode} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
              <span role="status">
                <StatusPill status={status} />
              </span>
              {!ended && playable && approvalLabel(game) && (
                <span className="lg:hidden 2xl:inline">{approvalLabel(game)}</span>
              )}
              <span className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${connected ? 'bg-mint' : 'bg-coral'}`} />
                {connected ? 'מחובר' : 'מתחבר…'}
              </span>
            </div>
          </div>
          {!ended && (
            <p className="flex flex-wrap items-center gap-x-5 leading-tight lg:max-xl:flex-col lg:max-xl:items-start">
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
        </div>
      </TopBar>

      {!ended && !playable && <ApprovalNotice game={game} />}
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_350px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(400px,28%)] xl:gap-8">
        {/* The question in a box of its own size, and under it the buttons that run the game. */}
        <div className="flex min-h-0 min-w-0 flex-col justify-center gap-5 [@media(min-height:720px)]:gap-8">
          {lobby && (
            <Card className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 flex-col sm:!p-5">
              <WaitingRoom game={game} open={playable} />
            </Card>
          )}
          {!lobby && !ended && (
            <div
              tabIndex={0}
              role="region"
              aria-label="השאלה הנוכחית"
              className={`mx-auto flex min-h-0 w-full max-w-3xl flex-col gap-3 overflow-y-auto rounded-3xl bg-white p-4 shadow-[0_6px_28px_rgba(75,50,184,0.08)] [@media(min-height:640px)]:gap-4 [@media(min-height:640px)]:p-6 [&>*]:shrink-0 ${survey ? 'ring-2 ring-mint' : ''}`}
            >
              {status === 'PAUSED' && (
                <p
                  role="status"
                  className="rounded-2xl bg-coral/25 px-4 py-1.5 text-center text-sm"
                >
                  ❚❚ המשחק בהפסקה.
                  {msLeft !== null && msLeft > 0 && ' השעון ממשיך, ואפשר עוד לענות על השאלה.'}
                </p>
              )}
              <QuestionStage game={game} msLeft={msLeft} />
            </div>
          )}
          {ended ? (
            <Card className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 text-center">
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
            </Card>
          ) : (
            <Controls game={game} playable={playable} busy={busy} act={act} reload={reload} />
          )}
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-5">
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
  );
}
