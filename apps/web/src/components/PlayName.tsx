'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Plays a caller's recorded name, as they said it on their first call. The audio comes from the
 * API, which fetches it from the Yemot system.
 */
export function PlayName({
  participantId,
  name,
  dark = false,
}: {
  participantId: string;
  /** Whose recording it is, for the button's label. */
  name: string;
  dark?: boolean;
}) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<'idle' | 'playing' | 'error'>('idle');

  useEffect(() => () => audio.current?.pause(), []);

  async function play() {
    audio.current?.pause();
    const a = new Audio(`/api/callers/${participantId}/name.wav`);
    audio.current = a;
    a.onended = () => setState('idle');
    a.onerror = () => setState('error');
    setState('playing');
    try {
      await a.play();
    } catch {
      setState('error');
    }
  }

  const label = state === 'error' ? `ההקלטה של ${name} לא זמינה` : `השמעת השם המוקלט של ${name}`;
  return (
    <button
      type="button"
      onClick={play}
      aria-label={label}
      title={label}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm transition ${
        state === 'error'
          ? 'bg-coral/30 text-danger'
          : state === 'playing'
            ? 'animate-pulse-dot bg-mint text-midnight'
            : dark
              ? 'bg-white/10 text-white hover:bg-white/20'
              : 'bg-haze text-ink hover:bg-lilac-soft'
      }`}
    >
      {state === 'error' ? '!' : '♪'}
    </button>
  );
}
