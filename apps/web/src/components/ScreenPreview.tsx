'use client';

import { useEffect, useState } from 'react';

type Size = 'small' | 'large' | 'hidden';

/**
 * A small live window on the control page showing exactly what the room sees on the projector
 * (the screen page itself, scaled down). It can be enlarged to a floating window, or folded away.
 */
export function ScreenPreview({ gameId }: { gameId: string }) {
  const [size, setSize] = useState<Size>('small');
  useEffect(() => {
    const saved = localStorage.getItem('klk-preview') as Size | null;
    if (saved === 'small' || saved === 'hidden') setSize(saved);
  }, []);
  const choose = (s: Size) => {
    setSize(s);
    if (s !== 'large') localStorage.setItem('klk-preview', s);
  };

  const btn =
    'flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-sm text-lilac-soft transition hover:bg-white/15 hover:text-white';
  const large = size === 'large';
  return (
    <>
      {/* Keeps the side column's place while the window floats. */}
      {large && <div className="aspect-video w-full rounded-[28px] bg-mist-2" />}
      <div
        className={`overflow-hidden bg-midnight ring-1 ring-white/10 ${
          large
            ? 'dialog-pop fixed bottom-4 left-[64px] z-40 w-[min(1000px,calc(100vw-80px))] rounded-2xl shadow-[0_18px_50px_rgba(22,15,51,0.5)]'
            : 'rounded-[28px] shadow-[0_8px_24px_rgba(22,15,51,0.18)]'
        }`}
      >
        <div className="flex items-center gap-1 ps-4 pe-2 text-white">
          <span className="relative me-1 flex h-2 w-2">
            <span className="animate-ping-soft absolute inset-0 rounded-full bg-coral" />
            <span className="relative h-2 w-2 rounded-full bg-coral" />
          </span>
          <span className="min-w-0 flex-1 text-sm">מה המשתתפים רואים</span>
          {size !== 'hidden' && (
            <button
              className={btn}
              aria-label={large ? 'הקטנת התצוגה' : 'הגדלת התצוגה'}
              title={large ? 'הקטנה' : 'הגדלה'}
              onClick={() => choose(large ? 'small' : 'large')}
            >
              {large ? '⤡' : '⤢'}
            </button>
          )}
          <a
            className={btn}
            href={`/screen/${gameId}`}
            target="_blank"
            rel="noreferrer"
            aria-label="פתיחת מסך ההקרנה בלשונית חדשה"
            title="פתיחת מסך ההקרנה"
          >
            ⧉
          </a>
          <button
            className={btn}
            aria-label={size === 'hidden' ? 'הצגת התצוגה' : 'הסתרת התצוגה'}
            title={size === 'hidden' ? 'הצגה' : 'הסתרה'}
            onClick={() => choose(size === 'hidden' ? 'small' : 'hidden')}
          >
            {size === 'hidden' ? '▾' : '—'}
          </button>
        </div>
        {size !== 'hidden' && (
          <iframe
            src={`/screen/${gameId}`}
            title="תצוגה מקדימה של מסך ההקרנה"
            className="pointer-events-none block aspect-video w-full border-0"
            tabIndex={-1}
          />
        )}
      </div>
    </>
  );
}
