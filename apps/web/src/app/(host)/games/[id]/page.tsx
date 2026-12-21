'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ApprovalNotice, approvalLabel, isPlayable } from '@/components/Approval';
import { Controls } from '@/components/control/Controls';
import { PlayersPanel } from '@/components/control/PlayersPanel';
import { QuestionStage } from '@/components/control/QuestionStage';
import { ScreenPanel } from '@/components/control/ScreenPanel';
import { WaitingRoom } from '@/components/control/WaitingRoom';
import { DeleteGameButton } from '@/components/DeleteGame';
import { Leaderboard } from '@/components/Leaderboard';
import { Logo, LogoMark } from '@/components/Logo';
import { AccountChip } from '@/components/Nav';
import { SoundButton, useScreenSounds } from '@/components/ScreenFx';
import { SideMenu } from '@/components/SideMenu';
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
      <div className="flex flex-col items-start gap-4">
        <SideMenu />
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
    <div className="flex min-h-0 flex-1 flex-col gap-4 [@media(min-height:720px)]:gap-6">
      {/* Which game, how to join it, the sound, and who is logged in. */}
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <SideMenu>
          <DeleteGameButton
            id={game.id}
            title={game.title}
            running={!ended}
            onDeleted={() => router.push('/history')}
          />
        </SideMenu>
        <Link href="/quizzes" aria-label="Clicker, לדף הבית" className="shrink-0">
          <span className="hidden xl:inline">
            <Logo size={36} />
          </span>
          <span className="xl:hidden">
            <LogoMark size={44} />
          </span>
        </Link>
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
        {!ended && <SoundButton />}
        <AccountChip compact />
      </div>

      {!ended && !playable && <ApprovalNotice game={game} />}
      {error && <ErrorNote>{error}</ErrorNote>}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_350px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(400px,28%)] xl:gap-8">
        <Card
          className={`flex min-h-0 min-w-0 flex-col gap-4 sm:!p-5 ${survey && !lobby && !ended ? 'ring-4 ring-mint/50' : ''}`}
        >
          {lobby && <WaitingRoom game={game} open={playable} />}
          {!lobby && !ended && (
            <div
              tabIndex={0}
              role="region"
              aria-label="השאלה הנוכחית"
              className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1 [&>*]:shrink-0"
            >
              {status === 'PAUSED' && (
                <p role="status" className="rounded-2xl bg-coral/25 px-4 py-2 text-center">
                  ❚❚ המשחק בהפסקה.
                  {msLeft !== null && msLeft > 0 && ' השעון ממשיך, ואפשר עוד לענות על השאלה.'}
                </p>
              )}
              <QuestionStage game={game} msLeft={msLeft} />
            </div>
          )}
          {ended ? (
            <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 text-center">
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
          ) : (
            <Controls game={game} playable={playable} busy={busy} act={act} reload={reload} />
          )}
        </Card>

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
