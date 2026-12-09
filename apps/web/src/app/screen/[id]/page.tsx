'use client';

import { useParams } from 'next/navigation';
import { AnswerBars } from '@/components/AnswerBars';
import { Blobs } from '@/components/Blobs';
import { Countdown } from '@/components/Countdown';
import { KeyBadge } from '@/components/KeyBadge';
import { Leaderboard } from '@/components/Leaderboard';
import { Logo } from '@/components/Logo';
import { DIAL_NUMBER, KEY_COLORS } from '@/lib/config';
import { useGame } from '@/lib/use-game';

/** The big screen in the room. Shows nothing the host must keep hidden until they reveal it. */
export default function ScreenPage() {
  const { id } = useParams<{ id: string }>();
  const { game, msLeft } = useGame(id);

  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-midnight text-white">
      <Blobs dark />
      <div className="flex min-h-screen flex-col px-12 py-10">
        <div className="flex items-center justify-between">
          <Logo light />
          {game && game.status !== 'ENDED' && (
            <span className="rounded-full bg-white/10 px-5 py-2 text-lg text-lilac-soft">
              ☎ <span dir="ltr">{DIAL_NUMBER}</span> · קוד{' '}
              <span className="font-display text-sun" dir="ltr">
                {game.pin}
              </span>
            </span>
          )}
        </div>
        {!game ? (
          <div className="flex flex-1 items-center justify-center">
            <span className="animate-hop font-display flex h-20 w-20 items-center justify-center rounded-3xl bg-sun text-4xl text-midnight">
              1
            </span>
          </div>
        ) : game.status === 'LOBBY' ? (
          <Lobby
            pin={game.pin}
            title={game.title}
            count={game.connectedCalls}
            joins={game.recentJoins}
          />
        ) : game.status === 'ENDED' ? (
          <Final
            title={game.title}
            mode={game.mode}
            participants={game.participants}
            rows={game.leaderboard}
          />
        ) : game.question ? (
          <div className="flex flex-1 flex-col gap-8 pt-10">
            <Steps current={game.question.position} total={game.questionCount} />
            <div className="flex items-start justify-between gap-10">
              <h1 className="font-display text-5xl leading-tight">{game.question.text}</h1>
              {msLeft !== null ? (
                <Countdown msLeft={msLeft} totalSec={game.question.timeLimitSec} size={160} />
              ) : (
                <span className="shrink-0 rounded-full bg-white/10 px-6 py-3 text-xl text-lilac-soft">
                  {game.status === 'PAUSED' ? '❚❚ הפסקה' : 'השאלה נסגרה'}
                </span>
              )}
            </div>
            <div className="grid flex-1 gap-10 lg:grid-cols-[1fr_360px]">
              <div className="flex flex-col justify-start gap-6 pt-4">
                {game.status === 'QUESTION_OPEN' ? (
                  <OpenOptions options={game.question.options} />
                ) : (
                  <AnswerBars
                    dark
                    options={game.question.options}
                    counts={game.answerCounts}
                    correctOption={game.question.correctOption}
                    showCorrect={game.answerRevealed}
                  />
                )}
                <p className="text-xl text-lilac-soft">
                  <span className="font-display text-3xl text-white">{game.answered}</span> ענו מתוך{' '}
                  {game.connectedCalls} על הקו
                </p>
              </div>
              {game.mode === 'QUIZ' && game.status !== 'QUESTION_OPEN' && (
                <div className="self-start rounded-[40px] bg-white/8 p-6">
                  <h2 className="font-display mb-4 text-2xl text-sun">מובילים</h2>
                  <Leaderboard dark rows={game.leaderboard} />
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Lobby({
  pin,
  title,
  count,
  joins,
}: {
  pin: string;
  title: string;
  count: number;
  joins: string[];
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-10 text-center">
      <h1 className="font-display text-4xl text-lilac-soft">{title}</h1>
      <div className="flex flex-col items-center gap-4">
        <p className="text-2xl">
          חייגו ל־
          <span className="font-display text-sun" dir="ltr">
            {DIAL_NUMBER}
          </span>{' '}
          והקישו את הקוד
        </p>
        <div className="flex gap-3" dir="ltr">
          {pin.split('').map((d, i) => (
            <span
              key={i}
              className="animate-pop font-display flex h-28 w-24 items-center justify-center rounded-[28px] text-7xl text-midnight shadow-[0_10px_0_rgba(0,0,0,0.25)]"
              style={{ background: KEY_COLORS[i % 4], animationDelay: `${i * 0.15}s` }}
            >
              {d}
            </span>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-4 rounded-full bg-white/10 px-8 py-4">
        <span className="relative flex h-4 w-4">
          <span className="animate-ping-soft absolute inset-0 rounded-full bg-mint" />
          <span className="relative h-4 w-4 rounded-full bg-mint" />
        </span>
        <span className="font-display text-4xl">{count}</span>
        <span className="text-xl text-lilac-soft">על הקו</span>
      </div>
      <ul className="flex min-h-12 max-w-4xl flex-wrap justify-center gap-3">
        {joins.map((n, i) => (
          <li
            key={`${n}-${i}`}
            className="animate-rise-in rounded-full bg-white/12 px-5 py-2 text-xl"
            dir="auto"
          >
            {n}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Steps({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-lg text-lilac-soft">
        שאלה {current} מתוך {total}
      </span>
      <div className="flex gap-1.5">
        {Array.from({ length: Math.min(total, 30) }, (_, i) => (
          <span
            key={i}
            className={`h-2.5 rounded-full transition-all ${i + 1 === current ? 'w-8 bg-sun' : i + 1 < current ? 'w-2.5 bg-lilac' : 'w-2.5 bg-white/15'}`}
          />
        ))}
      </div>
    </div>
  );
}

function OpenOptions({ options }: { options: string[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {options.map((o, i) => (
        <li
          key={i}
          className="flex items-center gap-4 rounded-full bg-white/8 py-3 ps-3 pe-6 text-3xl"
        >
          <KeyBadge n={i + 1} size="lg" />
          {o}
        </li>
      ))}
    </ul>
  );
}

function Final({
  title,
  mode,
  participants,
  rows,
}: {
  title: string;
  mode: 'QUIZ' | 'POLL';
  participants: number;
  rows: { rank: number; name: string; score: number }[];
}) {
  const podium = rows.slice(0, 3);
  const order = [podium[1], podium[0], podium[2]];
  const heights = ['h-40', 'h-56', 'h-32'];
  const colors = ['#CFC7F0', '#FFC94D', '#FF7A6B'];
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-10 text-center">
      <h1 className="font-display text-5xl">{mode === 'QUIZ' ? 'המנצחים!' : 'תודה שהשתתפתם!'}</h1>
      <p className="text-2xl text-lilac-soft">
        {title} · {participants} משתתפים
      </p>
      {mode === 'QUIZ' && podium.length > 0 && (
        <div className="flex items-end gap-6">
          {order.map((r, i) =>
            r ? (
              <div
                key={r.rank}
                className="animate-rise-in flex w-56 flex-col items-center gap-3"
                style={{ animationDelay: `${[0.4, 0.8, 0][i]}s` }}
              >
                <span className="truncate text-2xl" dir="auto">
                  {r.name}
                </span>
                <span className="font-display text-xl text-sun">
                  {r.score.toLocaleString('he-IL')}
                </span>
                <div
                  className={`font-display flex w-full items-start justify-center rounded-t-[32px] pt-4 text-5xl text-midnight ${heights[i]}`}
                  style={{ background: colors[i] }}
                >
                  {r.rank}
                </div>
              </div>
            ) : (
              <div key={`empty-${i}`} className="w-56" />
            ),
          )}
        </div>
      )}
    </div>
  );
}
