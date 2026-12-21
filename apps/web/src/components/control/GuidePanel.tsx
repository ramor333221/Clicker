'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { ExplainedList } from '@/components/Explained';
import { HelpIcon, XIcon } from '@/components/Icons';
import { guideFor } from '@/lib/guide';
import type { GameSnapshot } from '@/lib/types';

/**
 * The explanations beside a game, in place of the participants' screen while open. They follow the
 * game: what is happening now, what to press, and what every button on the page does.
 */
export function GuidePanel({
  game,
  playable,
  onClose,
}: {
  game: GameSnapshot;
  playable: boolean;
  onClose: () => void;
}) {
  const g = guideFor(game, playable);
  const title = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  // A new step starts from its top.
  useEffect(() => {
    body.current?.scrollTo(0, 0);
  }, [g.now]);
  return (
    <section
      aria-labelledby="guide-title"
      className="flex min-h-0 flex-1 flex-col gap-3 rounded-3xl border-2 border-sun bg-white p-4 shadow-[0_6px_28px_rgba(75,50,184,0.08)] max-lg:order-first"
    >
      <div className="flex shrink-0 items-center gap-2">
        <HelpIcon className="text-2xl text-violet" />
        <h2
          id="guide-title"
          ref={title}
          tabIndex={-1}
          className="font-display flex-1 text-xl outline-none"
        >
          מה עושים עכשיו?
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-11 items-center gap-1.5 rounded-xl bg-haze px-3 text-sm font-medium transition hover:bg-mist-2"
        >
          <XIcon /> סגירת ההסברים
        </button>
      </div>
      <div
        ref={body}
        tabIndex={0}
        role="region"
        aria-label="ההסברים"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pe-1 [&>*]:shrink-0"
      >
        <div role="status" className="flex flex-col gap-2 rounded-2xl bg-[#FFF8E6] p-3">
          <p className="font-bold">{g.now}</p>
          <ol className="flex flex-col gap-2">
            {g.todo.map((x, i) => (
              <li key={x} className="flex gap-2.5 leading-snug">
                <span className="font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sun text-sm text-midnight">
                  {i + 1}
                </span>
                {x}
              </li>
            ))}
          </ol>
        </div>
        <h3 className="font-display">מה עושה כל כפתור</h3>
        <ExplainedList items={g.buttons} />
        <Link
          href="/help"
          target="_blank"
          className="inline-flex min-h-11 items-center self-start text-sm text-violet underline underline-offset-4"
        >
          לדף העזרה המלא (חלון חדש)
        </Link>
      </div>
    </section>
  );
}
