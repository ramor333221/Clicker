'use client';

import { useEffect, useRef, useState } from 'react';
import { KEY_COLORS } from '@/lib/config';
import {
  audioReady,
  enableAudio,
  holdAudio,
  isMusicOn,
  isMuted,
  setMood,
  setMusic,
  setMuted,
  sfx,
} from '@/lib/sound';
import type { GameSnapshot } from '@/lib/types';
import { MusicIcon, SoundIcon } from './Icons';

/** Plays the game's sounds as it moves on, and silences everything once it is over. */
export function useScreenSounds(game: GameSnapshot | null, msLeft: number | null): void {
  const prev = useRef<GameSnapshot | null>(null);
  const lastTick = useRef<number | null>(null);
  const timeUpFor = useRef<string | null>(null);
  const lastPluck = useRef(0);

  // Sound only while the game runs: when it ends (or this page closes) the tune stops at once and,
  // after the winners' fanfare, the audio is shut off completely.
  const ended = game?.status === 'ENDED';
  useEffect(() => {
    holdAudio(ended);
  }, [ended]);
  useEffect(() => () => holdAudio(true), []);

  // The tune quickens while a question is open.
  const tense = game?.status === 'QUESTION_OPEN' && msLeft !== null && msLeft > 0;
  useEffect(() => {
    setMood(tense ? 'tense' : 'calm');
  }, [tense]);

  useEffect(() => {
    const p = prev.current;
    prev.current = game;
    if (!game || !p || p.id !== game.id || !audioReady()) return;
    if (game.connectedCalls > p.connectedCalls || game.participants > p.participants) sfx.join();
    const sameQuestion = p.question?.id === game.question?.id;
    if (game.status === 'QUESTION_OPEN' && (p.status !== 'QUESTION_OPEN' || !sameQuestion)) {
      sfx.question();
    }
    // Answers coming in: a small pluck (at most a few a second, however many arrive).
    if (sameQuestion && game.answered > p.answered && Date.now() - lastPluck.current > 150) {
      lastPluck.current = Date.now();
      sfx.answer();
    }
    if (p.status === 'QUESTION_OPEN' && game.status === 'QUESTION_CLOSED') timeUp(game);
    if (game.screenBoard !== p.screenBoard && game.screenBoard !== 'NONE') sfx.board();
    if (p.status !== 'ENDED' && game.status === 'ENDED') sfx.winners();
  }, [game]);

  // The last five seconds: one tick a second; at zero, the bell and the results.
  useEffect(() => {
    if (msLeft === 0 && game?.status === 'QUESTION_OPEN' && audioReady()) timeUp(game);
    if (msLeft === null || msLeft <= 0 || msLeft > 5_000 || !audioReady()) {
      if (msLeft === null || msLeft > 5_000) lastTick.current = null;
      return;
    }
    const sec = Math.ceil(msLeft / 1000);
    if (lastTick.current !== sec) {
      lastTick.current = sec;
      sfx.tick(sec);
    }
  }, [msLeft]);

  /** Once per question: the bell, then (in a quiz) the sound of the right answer appearing. */
  function timeUp(g: GameSnapshot) {
    const q = g.question;
    if (!q || timeUpFor.current === q.id) return;
    timeUpFor.current = q.id;
    sfx.timeUp();
    if (g.mode === 'QUIZ' && q.correctOption != null) sfx.reveal(0.8);
  }
}

/**
 * The host's sound switch, on the control page: the computer that runs the game plays the sounds
 * (through the room's speakers). Browsers allow sound only after a click, so the first click turns
 * sound on; then sound and the background tune switch separately.
 */
export function SoundControls() {
  const [ready, setReady] = useState(false);
  const [muted, setM] = useState(false);
  const [music, setMu] = useState(true);
  useEffect(() => {
    setM(isMuted());
    setMu(isMusicOn());
    setReady(audioReady());
  }, []);

  if (!ready) {
    return (
      <button
        onClick={() => void enableAudio().then(() => setReady(true))}
        className="flex min-h-11 items-center gap-2 rounded-full bg-sun px-4 py-2 font-medium text-midnight shadow-[0_4px_0_#C9962A] transition hover:scale-105"
      >
        <SoundIcon className="text-xl" /> הפעלת צלילים
      </button>
    );
  }
  const btn = (on: boolean) =>
    `flex h-11 items-center gap-1.5 rounded-full px-3 text-sm transition ${on ? 'bg-mint/40 text-ink' : 'bg-mist-2 text-ink-soft'} hover:brightness-95`;
  return (
    <span className="flex gap-2">
      <button
        className={btn(!muted)}
        aria-label="צלילים"
        aria-pressed={!muted}
        title={muted ? 'הפעלת צלילים' : 'השתקה'}
        onClick={() => {
          setMuted(!muted);
          setM(!muted);
        }}
      >
        <SoundIcon off={muted} className="text-xl" /> {muted ? 'מושתק' : 'צלילים'}
      </button>
      <button
        className={btn(music && !muted)}
        aria-label="מנגינת רקע"
        aria-pressed={music}
        title={music ? 'כיבוי מנגינת רקע' : 'הפעלת מנגינת רקע'}
        onClick={() => {
          setMusic(!music);
          setMu(!music);
        }}
      >
        <MusicIcon off={!music} className="text-xl" /> מנגינה
      </button>
    </span>
  );
}

/** Confetti over the whole screen for a few seconds. `burst` changes to fire again. */
export function Confetti({ burst, count = 90 }: { burst: number; count?: number }) {
  const [pieces, setPieces] = useState<
    { id: number; left: number; delay: number; dur: number; color: string }[]
  >([]);
  useEffect(() => {
    if (burst === 0) return;
    setPieces(
      Array.from({ length: count }, (_, i) => ({
        id: burst * 1000 + i,
        left: Math.random() * 100,
        delay: Math.random() * 0.8,
        dur: 2.4 + Math.random() * 2,
        color: [...KEY_COLORS, '#CFC7F0'][i % 5]!,
      })),
    );
    const t = setTimeout(() => setPieces([]), 5_500);
    return () => clearTimeout(t);
  }, [burst, count]);
  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti-piece"
          style={{
            left: `${p.left}%`,
            background: p.color,
            animationDuration: `${p.dur}s`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

/** Keypad keys drifting slowly behind the lobby. */
export function FloatingKeys() {
  const keys = [
    { n: 1, left: '6%', top: '22%', size: 84, dur: 7 },
    { n: 2, left: '86%', top: '18%', size: 70, dur: 8.5 },
    { n: 3, left: '10%', top: '70%', size: 66, dur: 9 },
    { n: 4, left: '82%', top: '68%', size: 90, dur: 7.5 },
  ];
  return (
    <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
      {keys.map((k) => (
        <span
          key={k.n}
          className="float-key font-display absolute flex items-center justify-center rounded-[26%] text-midnight opacity-25 shadow-[0_8px_0_rgba(0,0,0,0.3)]"
          style={{
            left: k.left,
            top: k.top,
            width: `${k.size / 16}rem`,
            height: `${k.size / 16}rem`,
            fontSize: `${k.size / 32}rem`,
            background: KEY_COLORS[k.n - 1],
            animationDuration: `${k.dur}s`,
          }}
        >
          {k.n}
        </span>
      ))}
    </div>
  );
}

/** A number that bumps when it changes. */
export function Bump({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span key={value} className={`bump inline-block ${className}`}>
      {value}
    </span>
  );
}
