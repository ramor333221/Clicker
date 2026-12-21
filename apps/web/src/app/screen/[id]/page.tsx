'use client';

import { useParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { AnswerBars } from '@/components/AnswerBars';
import { Blobs } from '@/components/Blobs';
import { Countdown } from '@/components/Countdown';
import { Leaderboard } from '@/components/Leaderboard';
import { BoltIcon, FlaskIcon, PhoneIcon, TrophyIcon, UsersIcon } from '@/components/Icons';
import { Logo } from '@/components/Logo';
import { OwnerFooter } from '@/components/OwnerFooter';
import { partLook } from '@/components/Parts';
import { clock } from '@/components/Trial';
import { Bump, Confetti, FloatingKeys } from '@/components/ScreenFx';
import { KEY_COLORS } from '@/lib/config';
import { useDialNumber } from '@/lib/public-info';
import { ScreenLangContext, useScreenText } from '@/lib/screen-text';
import type { GameSnapshot } from '@/lib/types';
import { isAsking, useGame } from '@/lib/use-game';

/** The big screen in the room. Shows nothing the host must keep hidden until they reveal it. */
export default function ScreenPage() {
  const { id } = useParams<{ id: string }>();
  const { game, msLeft, trialLeft } = useGame(id);
  const dial = useDialNumber();
  useFitScreen();
  useQuietScreen();

  // When time runs out (or the host closes the question) the results show at once: the
  // percentage for each answer and, in a quiz, the correct one.
  const timeUp = !!game && isAsking(game) && msLeft === 0;
  const showResults = !!game && (!isAsking(game) || timeUp);
  const hasAnswer = game?.question?.correctOption != null && game.mode === 'QUIZ';

  // Confetti only once, for the winners at the end.
  const [bigBurst, setBigBurst] = useState(0);
  const prev = useRef<typeof game>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = game;
    if (!game || !p || p.id !== game.id) return;
    if (p.status !== 'ENDED' && game.status === 'ENDED') setBigBurst((b) => b + 1);
  }, [game]);

  const live = !!game && game.status !== 'ENDED';
  const lang = game?.screenLang ?? 'he';

  return (
    <ScreenLangContext.Provider value={lang}>
      <ScreenBody
        game={game}
        msLeft={msLeft}
        trialLeft={trialLeft}
        dial={dial}
        live={live}
        timeUp={timeUp}
        showResults={showResults}
        hasAnswer={hasAnswer}
        bigBurst={bigBurst}
      />
    </ScreenLangContext.Provider>
  );
}

function ScreenBody({
  game,
  msLeft,
  trialLeft,
  dial,
  live,
  timeUp,
  showResults,
  hasAnswer,
  bigBurst,
}: {
  game: GameSnapshot | null;
  msLeft: number | null;
  trialLeft: number | null;
  dial: string | null;
  live: boolean;
  timeUp: boolean;
  showResults: boolean;
  hasAnswer: boolean;
  bigBurst: number;
}) {
  const t = useScreenText();
  return (
    <div
      className="relative isolate h-dvh w-full overflow-hidden bg-midnight text-white"
      dir={game?.screenLang === 'en' ? 'ltr' : 'rtl'}
      lang={game?.screenLang ?? 'he'}
    >
      <Blobs dark />
      <Confetti burst={bigBurst} count={140} />
      {game?.status === 'QUESTION_OPEN' && msLeft !== null && msLeft > 0 && msLeft <= 5_000 && (
        <div className="edge-alarm pointer-events-none fixed inset-0 z-0" aria-hidden="true" />
      )}
      {live && game && <SideFeed items={game.activity ?? []} serverNow={game.serverNow} />}
      {game?.trialUntil && (
        <p className="font-display absolute top-0 left-1/2 z-10 flex -translate-x-1/2 items-center gap-3 rounded-b-3xl bg-sun px-8 py-1.5 text-xl whitespace-nowrap text-midnight">
          <FlaskIcon /> {t.trial}
          {trialLeft !== null && (
            <>
              <span className="min-w-14 text-center text-2xl tabular-nums" dir="ltr">
                {clock(trialLeft)}
              </span>
              <span className="text-base">{t.trialLimit}</span>
            </>
          )}
        </p>
      )}
      <div className="flex h-full flex-col px-12 py-10">
        <header className="flex items-center justify-between">
          {/* The logo is sized in pixels: zoom it with the rest of the screen. */}
          <span style={{ zoom: 'var(--screen-scale, 1)' }}>
            <Logo light size={56} tagline={t.tagline} />
          </span>
          {live && game?.pin && (
            <span className="flex items-center gap-3">
              <span className="flex items-center gap-2 rounded-full bg-white/10 px-5 py-2 text-lg text-lilac-soft">
                <UsersIcon className="text-mint" />
                <Bump value={game.connectedCalls} className="font-display text-2xl text-white" />
                {t.onLine}
              </span>
              <span className="flex items-center gap-2 rounded-full bg-white/10 px-5 py-2 text-lg text-lilac-soft">
                <PhoneIcon className="text-sun" />
                {dial && (
                  <>
                    <span dir="ltr" className="font-display text-white">
                      {dial}
                    </span>
                    ·
                  </>
                )}
                {t.code}{' '}
                <span className="font-display text-sun" dir="ltr">
                  {game.pin}
                </span>
              </span>
            </span>
          )}
        </header>
        {/* The middle leaves room on the left for the names that pop in; header and footer don't. */}
        <main
          id="main"
          tabIndex={-1}
          className={`flex min-h-0 flex-1 flex-col ${live ? 'pe-[18.125rem]' : ''}`}
        >
          {game?.status === 'LOBBY' && !game.pin ? (
            // Until the admin approves the game there is nothing to join yet.
            <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
              <h1 className="font-display text-4xl text-lilac-soft" dir="auto">
                {game.title}
              </h1>
              <p className="font-display text-5xl">🔒 {t.notOpenYet}</p>
            </div>
          ) : game?.partScreen && game.status !== 'ENDED' ? (
            <PartScreen key={game.partScreen.number} part={game.partScreen} />
          ) : game && game.mode === 'QUIZ' && game.screenBoard !== 'NONE' ? (
            <BoardView
              all={game.screenBoard === 'ALL'}
              rows={game.leaderboard}
              participants={game.participants}
              title={game.title}
            />
          ) : !game ? (
            <div className="flex flex-1 items-center justify-center">
              <span className="animate-hop font-display flex h-20 w-20 items-center justify-center rounded-3xl bg-sun text-4xl text-midnight">
                1
              </span>
            </div>
          ) : game.status === 'LOBBY' ? (
            <Lobby
              dial={dial}
              pin={game.pin ?? ''}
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
              message={game.finalMessage ?? null}
            />
          ) : game.question ? (
            <QuestionView
              key={game.question.id}
              game={game}
              question={game.question}
              msLeft={msLeft}
              timeUp={timeUp}
              showResults={showResults}
              hasAnswer={hasAnswer}
            />
          ) : null}
        </main>
        <OwnerFooter dark className="mt-14 shrink-0 pt-2" />
      </div>
    </div>
  );
}

/**
 * The screen is laid out for 1440-1600 × 900 and sized in rem, so setting the page's root font size
 * makes everything fill the screen exactly, on any projector or TV (and in the host's small
 * preview window).
 */
function useFitScreen() {
  useEffect(() => {
    const html = document.documentElement;
    const before = { font: html.style.fontSize, overflow: html.style.overflow };
    const fit = () => {
      const s = Math.min(window.innerWidth / 1440, window.innerHeight / 900);
      html.style.fontSize = `${16 * s}px`;
      html.style.setProperty('--screen-scale', String(s));
    };
    fit();
    html.style.overflow = 'hidden';
    window.addEventListener('resize', fit);
    return () => {
      window.removeEventListener('resize', fit);
      html.style.fontSize = before.font;
      html.style.overflow = before.overflow;
      html.style.removeProperty('--screen-scale');
    };
  }, []);
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

/**
 * No buttons on the projector: a double click anywhere switches full screen on and off, and the
 * mouse pointer hides after a few quiet seconds.
 */
function useQuietScreen() {
  useEffect(() => {
    if (window.self !== window.top) return; // the host's small preview window
    let t: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      document.body.style.cursor = '';
      document.body.classList.add('screen-awake'); // shows the accessibility button
      clearTimeout(t);
      t = setTimeout(() => {
        document.body.style.cursor = 'none';
        document.body.classList.remove('screen-awake');
      }, 2_500);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('dblclick', toggleFullscreen);
    return () => {
      clearTimeout(t);
      document.body.style.cursor = '';
      document.body.classList.remove('screen-awake');
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('dblclick', toggleFullscreen);
    };
  }, []);
}

function Lobby({
  dial,
  pin,
  title,
  count,
  joins,
}: {
  dial: string | null;
  pin: string;
  title: string;
  count: number;
  joins: string[];
}) {
  const t = useScreenText();
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center gap-10 text-center">
      <FloatingKeys />
      <h1 className="font-display text-4xl text-lilac-soft" dir="auto">
        {title}
      </h1>
      <div className="flex flex-col items-center gap-4">
        {dial ? (
          <p className="flex flex-col items-center gap-3 text-2xl">
            <span>{t.dialNumber}</span>
            <span
              className="font-display flex items-center gap-4 rounded-full bg-white px-10 py-4 text-6xl text-midnight shadow-[0_0.625rem_0_rgba(0,0,0,0.25)]"
              dir="ltr"
            >
              <PhoneIcon className="animate-pulse-dot text-violet" />
              {dial}
            </span>
            <span>{t.enterCode}</span>
          </p>
        ) : (
          <p className="text-2xl">{t.dialAndCode}</p>
        )}
        <div className="flex gap-3" dir="ltr">
          {pin.split('').map((d, i) => (
            <span
              key={i}
              className="animate-pop font-display flex h-28 w-24 items-center justify-center rounded-[1.75rem] text-7xl text-midnight shadow-[0_0.625rem_0_rgba(0,0,0,0.25)]"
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
        <Bump value={count} className="font-display text-4xl" />
        <span className="text-xl text-lilac-soft">{t.onLine}</span>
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

function Steps({
  current,
  total,
  practice,
}: {
  current: number;
  total: number;
  practice: boolean;
}) {
  const t = useScreenText();
  return (
    <div className="flex items-center gap-3">
      {practice ? (
        <span className="rounded-full bg-sun px-4 py-1 text-lg text-midnight">
          {t.practiceNoScore}
        </span>
      ) : (
        <span className="text-lg text-lilac-soft">{t.questionOf(current, total)}</span>
      )}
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

/** One question on the screen: the number pops in, then the question, the answers and the results. */
function QuestionView({
  game,
  question,
  msLeft,
  timeUp,
  showResults,
  hasAnswer,
}: {
  game: GameSnapshot;
  question: NonNullable<GameSnapshot['question']>;
  msLeft: number | null;
  timeUp: boolean;
  showResults: boolean;
  hasAnswer: boolean;
}) {
  const t = useScreenText();
  // The big intro plays only when the question has just opened, not when results are already up.
  const [intro, setIntro] = useState(game.status === 'QUESTION_OPEN');
  useEffect(() => {
    if (!intro) return;
    const t = setTimeout(() => setIntro(false), 1_800);
    return () => clearTimeout(t);
  }, [intro]);
  const delay = game.status === 'QUESTION_OPEN' ? 1.2 : 0;
  const practice = question.practice === true;
  // A survey question (no right answer) has its own look: mint, a vote, columns for results.
  const survey = question.correctOption === null;
  // The question takes at most two lines: the letters get smaller until it fits.
  const [titleRef, textSize] = useTwoLines(question.text);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 pt-5">
      {intro && (
        <div
          className="q-intro pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-midnight/85 backdrop-blur-sm"
          aria-hidden="true"
        >
          <div className="q-intro-card flex flex-col items-center gap-4">
            <span className="text-4xl text-lilac-soft">
              {practice ? t.practice : survey ? t.surveyQuestion(question.position) : t.question}
            </span>
            <span
              className={`font-display flex h-56 w-56 items-center justify-center rounded-[4rem] text-[9rem] text-midnight ${survey ? 'bg-mint shadow-[0_1.125rem_0_#1FA88A]' : 'bg-sun shadow-[0_1.125rem_0_#C9962A]'}`}
            >
              {practice ? '✎' : survey ? '📊' : question.position}
            </span>
          </div>
        </div>
      )}
      <div className="flex items-center gap-4">
        <Steps current={question.position} total={game.questionCount} practice={practice} />
        {survey && (
          <span className="rounded-full bg-mint px-4 py-1 text-lg text-midnight">
            {t.surveyChip}
          </span>
        )}
        {/* A break in the middle of a question: its clock stands still. */}
        {game.status === 'PAUSED' && !showResults && (
          <span className="rounded-full bg-coral px-6 py-2 text-2xl text-midnight">{t.paused}</span>
        )}
      </div>
      <div
        className={`flex items-center justify-between gap-10 rounded-[2.75rem] px-10 py-7 ${survey ? 'bg-mint/[0.08] ring-2 ring-mint/50' : 'bg-white/[0.07] ring-1 ring-white/10'}`}
      >
        <h1
          ref={titleRef}
          className={`font-display min-w-0 flex-1 leading-tight ${textSize}`}
          dir="auto"
        >
          {question.text.split(/\s+/).map((w, i) => (
            <span key={i} className="word-in" style={{ animationDelay: `${delay + i * 0.07}s` }}>
              {w}&nbsp;
            </span>
          ))}
        </h1>
        {msLeft !== null && !timeUp ? (
          <div
            className={`shrink-0 ${game.status === 'PAUSED' ? 'opacity-50' : msLeft <= 5_000 ? 'urgent' : ''}`}
          >
            <Countdown msLeft={msLeft} totalSec={question.timeLimitSec} size="9.5rem" />
          </div>
        ) : (
          <span
            className="stamp shrink-0 rounded-full bg-coral px-7 py-3 text-2xl text-midnight"
            style={{ animationDelay: '0s' }}
          >
            {game.status === 'PAUSED' ? t.paused : t.timeUp}
          </span>
        )}
      </div>
      <div
        className={`grid min-h-0 flex-1 gap-10 ${hasAnswer && !practice && showResults ? 'grid-cols-[minmax(0,1fr)_22.5rem]' : 'grid-cols-[minmax(0,1fr)]'}`}
      >
        <div className="flex min-h-0 flex-col gap-7 pt-1">
          {/* The answers take the room; the "answered" bar stays at the bottom in every state. */}
          <div className="flex min-h-0 flex-1 flex-col">
            {!showResults ? (
              survey ? (
                <VoteOptions options={question.options} delay={delay} />
              ) : (
                <OpenOptions options={question.options} delay={delay} />
              )
            ) : survey ? (
              <PollColumns options={question.options} counts={game.answerCounts} />
            ) : (
              <AnswerBars
                dark
                big
                options={question.options}
                counts={game.answerCounts}
                correctOption={question.correctOption}
                showCorrect={hasAnswer}
              />
            )}
          </div>
          <AnsweredMeter answered={game.answered} total={game.connectedCalls} />
        </div>
        {hasAnswer && !practice && showResults && (
          <ResultsPanel leaderboard={game.leaderboard} fastest={game.fastest ?? []} />
        )}
      </div>
    </div>
  );
}

/**
 * The part divider the host put on the projector, in the screen's usual frame (logo, line count,
 * code and footer stay), in place of the question. It stays until the host opens the question.
 */
function PartScreen({ part }: { part: NonNullable<GameSnapshot['partScreen']> }) {
  const t = useScreenText();
  const look = partLook(part.theme);
  return (
    <div
      className="part-screen flex min-h-0 flex-1 flex-col pt-5"
      style={{ '--part': look.color, '--part-deep': look.deep } as CSSProperties}
      aria-live="polite"
    >
      <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[2.75rem] bg-white/[0.07] ring-1 ring-white/10">
        <div className="part-screen-band absolute inset-x-0 top-1/2 h-[16rem] -translate-y-1/2" />
        <div className="part-intro-card relative flex flex-col items-center gap-5 px-12 text-center">
          <span
            className="font-display flex h-32 w-32 items-center justify-center rounded-[2.5rem] text-[4.5rem]"
            style={{
              background: look.color,
              color: look.ink,
              boxShadow: `0 0.75rem 0 ${look.deep}`,
            }}
            aria-hidden="true"
          >
            {look.emblem}
          </span>
          <span className="rounded-full bg-midnight/70 px-6 py-1.5 text-3xl tracking-wide text-white">
            {t.partN(part.number)}
          </span>
          <h1
            className={`font-display max-w-[60rem] rounded-[2rem] bg-midnight/70 px-8 py-3 leading-tight whitespace-pre-line ${
              part.title.length <= 30
                ? 'text-7xl'
                : part.title.length <= 80
                  ? 'text-5xl'
                  : 'text-4xl'
            }`}
            dir="auto"
          >
            {part.title}
          </h1>
        </div>
      </div>
    </div>
  );
}

/** Question sizes, largest first. */
const QUESTION_SIZES = ['text-7xl', 'text-6xl', 'text-5xl', 'text-4xl', 'text-3xl', 'text-2xl'];

/**
 * Picks the largest letter size at which the text fits in two lines: measures after each render
 * and steps down while it takes more. Measured again when the screen is resized.
 */
function useTwoLines(text: string) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => setStep(0), [text]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Lines = the different heights at which the words sit.
    const tops = new Set(
      Array.from(el.children, (w) => Math.round((w as HTMLElement).offsetTop / 4)),
    );
    if (tops.size > 2 && step < QUESTION_SIZES.length - 1) setStep(step + 1);
  });
  useEffect(() => {
    const again = () => setStep(0);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);
  return [ref, QUESTION_SIZES[step]!] as const;
}

/** Letter size for answers, by the longest one, so every answer fits its box. */
function answerSize(options: string[]): string {
  const longest = Math.max(...options.map((o) => o.length));
  return longest <= 22 ? 'text-4xl' : longest <= 45 ? 'text-3xl' : 'text-2xl';
}

/** While the question is open: big tiles in the phone keys' colours, springing in one by one. */
function OpenOptions({ options, delay }: { options: string[]; delay: number }) {
  const size = answerSize(options);
  return (
    <ul className="grid grid-cols-2 gap-6">
      {options.map((o, i) => (
        <li key={i} className="tile-in" style={{ animationDelay: `${delay + 0.3 + i * 0.13}s` }}>
          <div
            className="tile-float flex items-center gap-5 rounded-[2.25rem] p-4 pe-8 text-midnight shadow-[0_0.625rem_0_rgba(0,0,0,0.3)]"
            style={{ background: KEY_COLORS[i % 4], animationDelay: `${i * 0.45}s` }}
          >
            <span
              className="font-display flex h-20 w-20 shrink-0 items-center justify-center rounded-[1.625rem] bg-midnight text-5xl"
              style={{ color: KEY_COLORS[i % 4] }}
            >
              {i + 1}
            </span>
            <span className={`font-display min-w-0 leading-tight break-words ${size}`} dir="auto">
              {o}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * A survey question while it is open: a ballot rather than quiz tiles. Outlined rows in the key
 * colours, with a check box that pulses, so the room can tell at a glance there is no right answer.
 */
function VoteOptions({ options, delay }: { options: string[]; delay: number }) {
  const size = answerSize(options);
  return (
    <ul className="grid grid-cols-2 gap-5">
      {options.map((o, i) => (
        <li key={i} className="tile-in" style={{ animationDelay: `${delay + 0.3 + i * 0.13}s` }}>
          <div
            className="flex h-full items-center gap-5 rounded-[2.25rem] bg-white/[0.06] py-3 ps-3 pe-6 ring-[3px]"
            style={{ ['--tw-ring-color' as string]: KEY_COLORS[i % 4] }}
          >
            <span
              className="font-display flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-4xl text-midnight"
              style={{ background: KEY_COLORS[i % 4] }}
            >
              {i + 1}
            </span>
            <span className={`min-w-0 flex-1 leading-tight break-words ${size}`} dir="auto">
              {o}
            </span>
            <span
              className="vote-box flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[3px] text-2xl"
              style={{ borderColor: KEY_COLORS[i % 4], animationDelay: `${i * 0.3}s` }}
              aria-hidden="true"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Survey results: a column per answer, growing from the floor; the favourite gets a star. */
function PollColumns({ options, counts }: { options: string[]; counts: Record<string, number> }) {
  const n = options.map((_, i) => counts[String(i + 1)] ?? 0);
  const total = n.reduce((a, b) => a + b, 0);
  const pct = n.map((x) => (total ? Math.round((100 * x) / total) : 0));
  const top = Math.max(...pct);
  return (
    <div className="flex min-h-[15rem] flex-1 items-stretch justify-center gap-8">
      {options.map((label, i) => {
        const fav = total > 0 && pct[i] === top;
        return (
          <div key={i} className="flex max-w-[17rem] min-w-0 flex-1 flex-col items-center gap-2">
            <span
              className="stamp font-display flex items-baseline gap-2 text-5xl"
              style={{ animationDelay: `${0.7 + i * 0.15}s` }}
            >
              {fav && <span className="text-3xl">⭐</span>}
              {pct[i]}%<span className="text-lg text-lilac-soft">({n[i]})</span>
            </span>
            <div className="flex w-full flex-1 items-end rounded-t-[1.75rem] bg-white/[0.05]">
              <div
                className={`column-grow w-full rounded-t-[1.75rem] ${fav ? 'shine' : ''}`}
                style={{
                  height: `${Math.max(3, pct[i]!)}%`,
                  background: KEY_COLORS[i % 4],
                  animationDelay: `${0.2 + i * 0.15}s`,
                }}
              />
            </div>
            <span
              className={`flex w-full items-start justify-center gap-2 ${label.length > 40 ? 'text-lg' : label.length > 20 ? 'text-xl' : 'text-2xl'}`}
              dir="auto"
            >
              <span
                className="font-display flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg text-midnight"
                style={{ background: KEY_COLORS[i % 4] }}
              >
                {i + 1}
              </span>
              <span className="line-clamp-3 min-w-0 leading-snug break-words" title={label}>
                {label}
              </span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** How many on the line have answered, as a filling bar. */
function AnsweredMeter({ answered, total }: { answered: number; total: number }) {
  const t = useScreenText();
  const pct = total > 0 ? Math.min(100, (100 * answered) / total) : 0;
  return (
    <div className="flex shrink-0 items-center gap-5">
      <span className="shrink-0 text-2xl text-lilac-soft">
        <Bump value={answered} className="font-display text-4xl text-white" /> {t.answeredOf}{' '}
        <Bump value={total} className="font-display text-white" />
      </span>
      <div className="h-5 flex-1 overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out"
          style={{ width: `${pct}%`, background: 'linear-gradient(to left, #3DDBB0, #FFC94D)' }}
        />
      </div>
    </div>
  );
}

function Final({
  title,
  mode,
  participants,
  rows,
  message,
}: {
  title: string;
  mode: 'QUIZ' | 'POLL';
  participants: number;
  rows: { rank: number; name: string; score: number }[];
  /** The quiz's closing message, if the host wrote one. */
  message: string | null;
}) {
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3, 10);
  // Second, first, third; third rises first and first last.
  const order = [podium[1], podium[0], podium[2]];
  const heights = ['h-36', 'h-48', 'h-28'];
  const colors = ['#CFC7F0', '#FFC94D', '#FF7A6B'];
  const rise = [0.6, 1.2, 0];
  const t = useScreenText();
  const heading = mode === 'QUIZ' ? t.winners : t.thanks;
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center gap-5 text-center">
      <div
        className="rays pointer-events-none absolute top-1/2 left-1/2 -z-10 h-[94rem] w-[94rem] -translate-x-1/2 -translate-y-1/2"
        aria-hidden="true"
      />
      <h1 className="font-display text-6xl text-sun">
        {heading.split(' ').map((w, i) => (
          <span key={i} className="word-in" style={{ animationDelay: `${i * 0.15}s` }}>
            {w}&nbsp;
          </span>
        ))}
      </h1>
      <p className="text-2xl text-lilac-soft">
        <span dir="auto">{title}</span> · {t.participants(participants)}
      </p>
      {mode === 'QUIZ' && podium.length > 0 && (
        <div className="flex items-end gap-6">
          {order.map((r, i) =>
            r ? (
              <div key={r.rank} className="flex w-60 flex-col items-center gap-2">
                {r.rank === 1 && (
                  <span
                    className="animate-rise-in"
                    style={{ animationDelay: `${rise[i]! + 0.8}s` }}
                    aria-hidden="true"
                  >
                    <span className="crown inline-block text-5xl">👑</span>
                  </span>
                )}
                <span
                  className="animate-rise-in flex flex-col items-center gap-1"
                  style={{ animationDelay: `${rise[i]! + 0.6}s` }}
                >
                  <span className="max-w-60 truncate text-3xl" dir="auto">
                    {r.name}
                  </span>
                  <span className="font-display text-2xl text-sun">
                    {r.score.toLocaleString(t.numbers)}
                  </span>
                </span>
                <div
                  className={`podium-rise shine font-display flex w-full items-start justify-center rounded-t-[2.25rem] pt-4 text-5xl text-midnight shadow-[inset_0_-0.75rem_0_rgba(0,0,0,0.12)] ${heights[i]}`}
                  style={{ background: colors[i], animationDelay: `${rise[i]}s` }}
                >
                  {r.rank}
                </div>
              </div>
            ) : (
              <div key={`empty-${i}`} className="w-60" />
            ),
          )}
        </div>
      )}
      {mode === 'QUIZ' && rest.length > 0 && (
        <ol className="flex max-w-6xl flex-wrap justify-center gap-2.5">
          {rest.map((r, i) => (
            <li
              key={r.rank}
              className="animate-rise-in flex items-center gap-2 rounded-full bg-white/10 py-1 ps-1 pe-4 text-lg"
              style={{ animationDelay: `${2 + i * 0.12}s` }}
            >
              <span className="font-display flex h-9 w-9 items-center justify-center rounded-full bg-haze text-base text-midnight">
                {r.rank}
              </span>
              <span dir="auto">{r.name}</span>
              <span className="font-display text-sun">{r.score.toLocaleString(t.numbers)}</span>
            </li>
          ))}
        </ol>
      )}
      {message && (
        <p
          className={`animate-rise-in max-w-5xl rounded-[2rem] bg-white/10 px-10 py-5 leading-snug whitespace-pre-line ring-1 ring-white/15 ${message.length > 120 ? 'text-2xl' : 'text-4xl'}`}
          style={{ animationDelay: mode === 'QUIZ' ? '2.8s' : '0.6s' }}
          dir="auto"
        >
          {message}
        </p>
      )}
    </div>
  );
}

/** How long a join or an answer stays on the side of the screen. */
const FEED_MS = 30_000;
/** One row of the side feed, in rem (the projector scales rem to the screen). */
const FEED_ROW = 4.625;

/**
 * On the side of the projector: whoever just joined or answered jumps in at the top, the rest
 * slide down, and each name leaves after 30 seconds. Which key someone pressed is never shown.
 */
function SideFeed({
  items,
  serverNow,
}: {
  items: { id: string; kind: 'join' | 'answer'; name: string; at: string }[];
  serverNow: string;
}) {
  // The server's clock, so names leave on time even if this computer's clock is off.
  const [now, setNow] = useState(() => Date.now());
  const skew = useRef(0);
  useEffect(() => {
    skew.current = Date.parse(serverNow) - Date.now();
  }, [serverNow]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  const t = useScreenText();
  const shown = items
    .map((it) => ({ ...it, age: now + skew.current - Date.parse(it.at) }))
    .filter((it) => it.age < FEED_MS)
    .slice(0, 7);

  return (
    <aside
      aria-label={t.feedLabel}
      className="pointer-events-none absolute end-8 top-32 z-10 w-[16.25rem]"
      style={{ height: `${FEED_ROW * 7}rem` }}
    >
      {shown.map((it, i) => {
        const answer = it.kind === 'answer';
        const leaving = it.age > FEED_MS - 900;
        const initial = /^[\d\s-]+$/.test(it.name) ? '☎' : it.name.trim().charAt(0);
        return (
          <div
            key={it.id}
            className="absolute inset-x-0 transition-[top] duration-500 ease-[cubic-bezier(0.2,0.9,0.3,1.2)]"
            style={{ top: `${i * FEED_ROW}rem` }}
          >
            <div className={leaving ? 'feed-leave' : 'feed-jump'}>
              <div
                className={`relative flex items-center gap-3 rounded-full py-2 ps-2 pe-5 shadow-[0_0.625rem_1.875rem_rgba(0,0,0,0.3)] ${answer ? 'bg-sun text-midnight' : 'bg-white/15 text-white backdrop-blur'}`}
              >
                <span className="feed-ring absolute inset-0 rounded-full" aria-hidden="true" />
                <span
                  className={`font-display flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl ${answer ? 'bg-midnight text-sun' : 'bg-mint text-midnight'}`}
                >
                  {initial}
                </span>
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="truncate text-xl" dir="auto">
                    {it.name}
                  </span>
                  <span className={`text-xs ${answer ? 'text-midnight/70' : 'text-lilac-soft'}`}>
                    {answer ? t.answeredTag : t.joinedTag}
                  </span>
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </aside>
  );
}

/**
 * After each question: the leaders, and now and then the quickest on this question (among the
 * right answers), taking turns every few seconds.
 */
function ResultsPanel({
  leaderboard,
  fastest,
}: {
  leaderboard: GameSnapshot['leaderboard'];
  fastest: GameSnapshot['fastest'];
}) {
  const t = useScreenText();
  const [showFast, setShowFast] = useState(false);
  useEffect(() => {
    if (fastest.length === 0) return;
    const first = setTimeout(() => setShowFast(true), 2_500);
    const t = setInterval(() => setShowFast((f) => !f), 7_000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [fastest.length]);

  return (
    <div className="self-start rounded-[2.5rem] bg-white/8 p-6">
      {showFast && fastest.length > 0 ? (
        <div key="fast" className="slide-in">
          <h2 className="font-display mb-4 flex items-center gap-2 text-2xl text-mint">
            <BoltIcon /> {t.fastest}
          </h2>
          <ol className="flex flex-col gap-3">
            {fastest.map((f, i) => (
              <li
                key={f.participantId}
                className="flex items-center gap-3 rounded-full bg-white/10 py-2 ps-2 pe-4"
              >
                <span
                  className="font-display flex h-10 w-10 items-center justify-center rounded-full text-lg text-midnight"
                  style={{ background: ['#FFC94D', '#CFC6FF', '#FF9A8B'][i] }}
                >
                  {i + 1}
                </span>
                <span className="flex-1 truncate text-lg" dir="auto">
                  {f.name}
                </span>
                <span className="font-display text-lg text-sun" dir="ltr">
                  {(f.ms / 1000).toFixed(1)}s
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div key="lead" className="slide-in">
          <h2 className="font-display mb-4 flex items-center gap-2 text-2xl text-sun">
            <TrophyIcon /> {t.leaders}
          </h2>
          <Leaderboard dark rows={leaderboard} />
        </div>
      )}
    </div>
  );
}

/**
 * The host put the standings on the screen (mid-game or at the end): the top 10 in two big
 * columns, or everyone in a grid that scrolls slowly when it does not fit.
 */
function BoardView({
  all,
  rows,
  participants,
  title,
}: {
  all: boolean;
  rows: { rank: number; name: string; score: number; participantId: string }[];
  participants: number;
  title: string;
}) {
  const t = useScreenText();
  const shown = all ? rows : rows.slice(0, 10);
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const [scroll, setScroll] = useState(0);
  useEffect(() => {
    const measure = () =>
      setScroll(Math.max(0, (list.current?.scrollHeight ?? 0) - (box.current?.clientHeight ?? 0)));
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [shown.length]);

  return (
    <div className="slide-in flex flex-1 flex-col gap-6 pt-8">
      <div className="flex items-end justify-between gap-6">
        <h1 className="font-display flex items-center gap-3 text-5xl text-sun">
          <TrophyIcon /> {all ? t.everyone : t.top10}
        </h1>
        <span className="text-xl text-lilac-soft">
          <span dir="auto">{title}</span> · {t.participants(participants)}
        </span>
      </div>
      {shown.length === 0 ? (
        <p className="text-2xl text-lilac-soft">{t.noScores}</p>
      ) : (
        <div ref={box} className="relative min-h-0 flex-1 overflow-hidden">
          <ol
            ref={list}
            className={`grid gap-3 ${scroll > 0 ? 'board-scroll' : ''} ${all ? 'grid-cols-[repeat(auto-fill,minmax(16.875rem,1fr))]' : 'grid-flow-col grid-cols-2 grid-rows-5'}`}
            style={
              scroll > 0
                ? ({
                    animation: `board-scroll ${Math.max(12, scroll / 25)}s ease-in-out 2s infinite alternate`,
                    '--board-scroll': `-${scroll}px`,
                  } as CSSProperties)
                : undefined
            }
          >
            {shown.map((r, i) => (
              <li
                key={r.participantId}
                className={`animate-rise-in flex items-center gap-3 rounded-full ${r.rank <= 3 ? 'shine bg-white/14 ring-1 ring-sun/40' : 'bg-white/8'} ${all ? 'py-1.5 ps-1.5 pe-4' : 'py-3 ps-3 pe-6'}`}
                style={{ animationDelay: `${Math.min(i, 20) * 0.05}s` }}
              >
                <span
                  className={`font-display flex shrink-0 items-center justify-center rounded-full text-midnight ${all ? 'h-9 w-9 text-base' : 'h-14 w-14 text-2xl'}`}
                  style={{ background: ['#FFC94D', '#CFC7F0', '#FF7A6B'][r.rank - 1] ?? '#E4DEFF' }}
                >
                  {r.rank}
                </span>
                <span className={`flex-1 truncate ${all ? 'text-lg' : 'text-3xl'}`} dir="auto">
                  {r.name}
                </span>
                <span className={`font-display text-sun ${all ? 'text-lg' : 'text-3xl'}`}>
                  {r.score.toLocaleString(t.numbers)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
