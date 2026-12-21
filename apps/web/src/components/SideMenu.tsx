'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useDialogFocus } from '@/lib/use-dialog-focus';
import { HomeIcon, MenuIcon } from './Icons';
import { Logo } from './Logo';
import { NavItems } from './Nav';
import { OwnerFooter } from './OwnerFooter';

/**
 * The main menu, hidden at the side of the screen: a button that opens it. `children` are the
 * page's own rare actions, under the links.
 */
export function SideMenu({ children }: { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-medium shadow-[0_4px_16px_rgba(75,50,184,0.08)] transition hover:bg-mist-2"
      >
        <MenuIcon className="text-lg" /> תפריט
      </button>
      <Link
        href="/quizzes"
        title="דף הבית"
        className="relative flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-white px-3 text-sm font-medium whitespace-nowrap shadow-[0_4px_16px_rgba(75,50,184,0.08)] transition hover:bg-mist-2"
      >
        <HomeIcon className="text-lg" /> <span className="max-xl:sr-only">דף הבית</span>
      </Link>
      {open && (
        <Panel
          onClose={(back) => {
            setOpen(false);
            if (back) button.current?.focus();
          }}
        >
          {children}
        </Panel>
      )}
    </>
  );
}

function Panel({
  onClose,
  children,
}: {
  onClose: (backToButton: boolean) => void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // A choice here may open a dialog that takes the focus, so it is not always given back.
  useDialogFocus(box, false);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current(true);
    };
    // Any choice closes the menu, once the click has been handled.
    const onClick = (e: MouseEvent) => {
      const at = (e.target as Element | null)?.closest?.('a, button');
      if (at && at !== first.current && box.current?.contains(at)) {
        setTimeout(() => close.current(false), 0);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick, true);
    };
  }, []);
  return (
    <div
      className="dialog-fade fixed inset-0 z-50 bg-midnight/50"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose(true);
      }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label="תפריט"
        className="flex h-full w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto bg-white p-4 shadow-[0_18px_50px_rgba(22,15,51,0.35)]"
      >
        <div className="flex items-center justify-between">
          <Logo />
          <button
            ref={first}
            type="button"
            onClick={() => onClose(true)}
            className="min-h-11 rounded-full bg-mist-2 px-4 text-sm hover:bg-haze"
          >
            ✕ סגירה
          </button>
        </div>
        <nav aria-label="תפריט ראשי" className="flex flex-col items-stretch gap-1 *:text-start">
          <NavItems />
        </nav>
        {children}
        <OwnerFooter className="mt-auto" />
      </div>
    </div>
  );
}
