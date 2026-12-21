'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from './ui';

const KEY = 'klk-cookies';

function seen(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Tells first-time visitors what this browser keeps. Everything kept is needed for the system to
 * work, so it informs and does not ask. It blocks nothing: the page gets room at its end as tall
 * as the notice. Not on the projector, where it would cover the game. If statistics or tracking is
 * ever added, this must become "accept / decline", loading nothing before "accept".
 */
export function CookieNotice() {
  const projector = usePathname().startsWith('/screen/');
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(!seen());
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && seen()) setOpen(false);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const shown = open && !projector;
  useEffect(() => {
    const el = box.current;
    if (!shown || !el) return;
    const fit = () => {
      document.body.style.paddingBlockEnd = `${el.offsetHeight + 32}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => {
      watch.disconnect();
      document.body.style.paddingBlockEnd = '';
    };
  }, [shown]);

  if (!shown) return null;
  return (
    <div
      ref={box}
      role="region"
      aria-label="הודעת עוגיות"
      className="cookie-notice flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-3xl border-2 border-lilac-line bg-white p-4 text-ink shadow-[0_18px_50px_rgba(22,15,51,0.25)]"
    >
      <p className="min-w-0 flex-[1_1_16rem]">
        המערכת שומרת בדפדפן רק מה שצריך כדי לעבוד, כמו הכניסה, בחירות הנגישות והעדפות הצליל. פרטים ב
        <Link href="/privacy" className="text-violet underline underline-offset-4">
          מדיניות הפרטיות
        </Link>
        .
      </p>
      <Button
        onClick={() => {
          try {
            localStorage.setItem(KEY, '1');
          } catch {
            // Storage is off: the notice only closes for now.
          }
          setOpen(false);
        }}
      >
        הבנתי
      </Button>
    </div>
  );
}
