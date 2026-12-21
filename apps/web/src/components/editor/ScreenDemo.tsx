'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { PartTheme } from '@klikerim/contracts';
import { KEY_COLORS } from '@/lib/config';
import { useDialogFocus } from '@/lib/use-dialog-focus';
import { ExpandIcon } from '../Icons';
import { LogoMark } from '../Logo';
import { PART_LOOK } from '../Parts';

export type Demo =
  | {
      kind: 'question';
      text: string;
      options: string[];
      poll: boolean;
      practice: boolean;
      n: number;
    }
  | { kind: 'part'; title: string; theme: PartTheme; number: number }
  | { kind: 'end'; message: string };

/** What the participants will see, drawn as it is written, with a button that shows it large. */
export function ScreenDemo({ demo }: { demo: Demo }) {
  const [large, setLarge] = useState(false);
  return (
    <>
      <Screen demo={demo} />
      <button
        type="button"
        onClick={() => setLarge(true)}
        className="flex h-10 items-center justify-center gap-2 rounded-xl text-sm text-violet transition hover:bg-mist"
      >
        <ExpandIcon /> הצגה בגדול
      </button>
      {large && <Large demo={demo} onClose={() => setLarge(false)} />}
    </>
  );
}

function Large({ demo, onClose }: { demo: Demo; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useDialogFocus(box);
  useEffect(() => {
    button.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div
      className="dialog-fade fixed inset-0 z-50 flex items-center justify-center bg-midnight/70 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label="כך ייראה המסך של המשתתפים"
        className="dialog-pop flex w-[min(1100px,100%,140vh)] flex-col gap-3 rounded-3xl bg-white p-4"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="font-display text-lg">כך ייראה המסך של המשתתפים</p>
          <button
            ref={button}
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl bg-mist-2 px-4 text-sm hover:bg-haze"
          >
            סגירה
          </button>
        </div>
        <Screen demo={demo} />
      </div>
    </div>
  );
}

/** Text sized by the picture's own width, so the small and the large one look the same. */
const size = (cqw: number): CSSProperties => ({ fontSize: `${cqw}cqw` });

function Screen({ demo }: { demo: Demo }) {
  return (
    <div className="@container w-full">
      <div
        className="relative flex aspect-video w-full flex-col overflow-hidden rounded-[2.5cqw] bg-midnight p-[4cqw] text-white"
        style={{ backgroundImage: 'radial-gradient(circle at 85% 0%, #3b2a7a, transparent 55%)' }}
      >
        {demo.kind === 'question' && <Question demo={demo} />}
        {demo.kind === 'part' && <Part demo={demo} />}
        {demo.kind === 'end' && (
          <div className="flex flex-1 flex-col items-center justify-center gap-[2cqw] text-center">
            <span className="font-display text-sun" style={size(7)}>
              המנצחים!
            </span>
            <span
              className="line-clamp-4 rounded-[2cqw] bg-white/10 px-[3cqw] py-[1.5cqw] whitespace-pre-line"
              style={size(3.6)}
              dir="auto"
            >
              {demo.message.trim() || 'כאן תופיע הודעת הסיום'}
            </span>
          </div>
        )}
        <span className="absolute end-[3cqw] top-[3cqw] w-[6cqw] [&_svg]:h-auto [&_svg]:w-full">
          <LogoMark size={44} />
        </span>
      </div>
    </div>
  );
}

function Question({ demo }: { demo: Extract<Demo, { kind: 'question' }> }) {
  const long = demo.text.length > 70;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-[2.5cqw]">
      <span className="text-lilac-soft" style={size(2.8)}>
        {demo.practice ? (
          <span className="rounded-full bg-sun px-[1.5cqw] text-midnight">שאלת ניסיון</span>
        ) : demo.poll ? (
          <span className="rounded-full bg-mint px-[1.5cqw] text-midnight">סקר</span>
        ) : (
          `שאלה ${demo.n}`
        )}
      </span>
      <p
        className={`font-display line-clamp-3 flex min-h-[16cqw] items-center rounded-[2.5cqw] px-[3cqw] py-[1cqw] leading-tight ${demo.poll ? 'bg-mint/10 ring-1 ring-mint/60' : 'bg-white/10'}`}
        style={size(long ? 3.6 : 5)}
        dir="auto"
      >
        {demo.text.trim() || 'כאן תופיע השאלה'}
      </p>
      <ul className="grid flex-1 grid-cols-2 content-center gap-[2cqw]">
        {demo.options.map((o, i) => (
          <li
            key={i}
            className={`flex min-w-0 items-center gap-[1.5cqw] p-[1cqw] ${demo.poll ? 'rounded-full border-[0.4cqw] bg-white/5' : 'rounded-[2cqw] text-midnight'}`}
            style={demo.poll ? { borderColor: KEY_COLORS[i] } : { background: KEY_COLORS[i] }}
          >
            <span
              className={`font-display flex h-[6cqw] w-[6cqw] shrink-0 items-center justify-center ${demo.poll ? 'rounded-full text-midnight' : 'rounded-[1.5cqw] bg-midnight'}`}
              style={
                demo.poll
                  ? { ...size(3.4), background: KEY_COLORS[i] }
                  : { ...size(3.4), color: KEY_COLORS[i] }
              }
            >
              {i + 1}
            </span>
            <span className="min-w-0 truncate" style={size(3.4)} dir="auto">
              {o.trim() || `תשובה ${i + 1}`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Part({ demo }: { demo: Extract<Demo, { kind: 'part' }> }) {
  const look = PART_LOOK[demo.theme];
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-[2cqw] text-center">
      <span
        className="flex h-[13cqw] w-[13cqw] items-center justify-center rounded-[3.5cqw]"
        style={{ ...size(7), background: look.color, color: look.ink }}
        aria-hidden="true"
      >
        {look.emblem}
      </span>
      <span className="text-lilac-soft" style={size(3)}>
        חלק {demo.number}
      </span>
      <span
        className="font-display line-clamp-3 leading-tight whitespace-pre-line"
        style={size(demo.title.length > 40 ? 4.5 : 7)}
        dir="auto"
      >
        {demo.title.trim() || 'כאן תופיע הכותרת'}
      </span>
    </div>
  );
}
