'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  A11Y_DEFAULT,
  A11Y_KEY,
  applyA11y,
  readA11y,
  saveA11y,
  TEXT_STEPS,
  type A11yPrefs,
} from '@/lib/a11y';

type Toggle = Exclude<keyof A11yPrefs, 'text'>;

const TOGGLES: { key: Toggle; label: string }[] = [
  { key: 'contrast', label: 'ניגודיות גבוהה' },
  { key: 'links', label: 'הדגשת קישורים' },
  { key: 'font', label: 'גופן קריא' },
  { key: 'lines', label: 'מרווח שורות גדול' },
  { key: 'still', label: 'עצירת אנימציות' },
];

/**
 * The accessibility menu: a button at the left edge of every screen, in a margin the page keeps
 * free for it (`.a11y-fab` in globals.css). It only changes how things look. On the projector the
 * button shows when the mouse moves or by keyboard, and in the host's preview window not at all.
 */
export function AccessibilityMenu() {
  const projector = usePathname().startsWith('/screen/');
  const [prefs, setPrefs] = useState<A11yPrefs>(A11Y_DEFAULT);
  const [open, setOpen] = useState(false);
  const [framed, setFramed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setFramed(window.self !== window.top);
    const load = () => {
      const p = readA11y();
      setPrefs(p);
      applyA11y(p);
    };
    load();
    // Changed in another tab: follow it here too.
    const onStorage = (e: StorageEvent) => {
      if (e.key === A11Y_KEY || e.key === null) load();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  function change(p: A11yPrefs) {
    setPrefs(p);
    applyA11y(p);
    saveA11y(p);
  }

  if (framed) return null;
  const size = TEXT_STEPS[prefs.text]!;
  return (
    <div
      ref={box}
      className={projector ? 'a11y-on-projector' : undefined}
      onBlur={(e) => {
        // Tabbing on past the menu closes it.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        className="a11y-fab"
        aria-expanded={open}
        aria-controls="a11y-panel"
        onClick={() => setOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true">
          <circle cx="12" cy="3.6" r="2.3" />
          <path d="M20.6 7.1a1.2 1.2 0 0 0-1.4-.9c-2.2.5-4.7.9-7.2.9s-5-.4-7.2-.9a1.2 1.2 0 1 0-.5 2.3c1.5.4 3.2.7 4.9.9v3.8l-2.1 6.9a1.2 1.2 0 0 0 2.3.7l2.1-6.3h1l2.1 6.3a1.2 1.2 0 0 0 2.3-.7l-2.1-6.9V9.4c1.7-.2 3.4-.5 4.9-.9.6-.1 1-.8.9-1.4z" />
        </svg>
        <span>נגישות</span>
      </button>
      {open && (
        <div
          id="a11y-panel"
          role="group"
          aria-label="אפשרויות נגישות"
          className="a11y-panel flex flex-col gap-2 rounded-3xl bg-white p-4 text-ink shadow-[0_18px_50px_rgba(22,15,51,0.35)]"
        >
          <p className="font-display px-1 text-xl">נגישות</p>
          <div className="flex items-center gap-2 rounded-2xl bg-mist p-1.5">
            <span className="flex-1 px-2">
              גודל טקסט{' '}
              <span role="status" dir="ltr" className="font-medium">
                {size}%
              </span>
            </span>
            <StepButton
              label="הקטנת טקסט"
              disabled={prefs.text === 0}
              onClick={() => change({ ...prefs, text: prefs.text - 1 })}
            >
              −
            </StepButton>
            <StepButton
              label="הגדלת טקסט"
              disabled={prefs.text === TEXT_STEPS.length - 1}
              onClick={() => change({ ...prefs, text: prefs.text + 1 })}
            >
              +
            </StepButton>
          </div>
          {TOGGLES.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              aria-pressed={prefs[key]}
              onClick={() => change({ ...prefs, [key]: !prefs[key] })}
              className={`flex min-h-11 items-center justify-between gap-3 rounded-2xl border-2 px-3 py-2 text-start transition ${prefs[key] ? 'border-violet bg-violet text-white' : 'border-lilac-line bg-white text-ink hover:bg-mist-2'}`}
            >
              {label}
              <span aria-hidden="true" className="text-sm">
                {prefs[key] ? '✓ פועל' : 'כבוי'}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => change(A11Y_DEFAULT)}
            className="min-h-11 rounded-2xl bg-midnight px-3 py-2 text-white transition hover:bg-midnight-2"
          >
            איפוס
          </button>
          <Link
            href="/accessibility"
            target={projector ? '_blank' : undefined}
            onClick={() => setOpen(false)}
            className="flex min-h-11 items-center justify-center text-violet underline underline-offset-4"
          >
            הצהרת נגישות
          </Link>
        </div>
      )}
    </div>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  // aria-disabled, not disabled: at the last step the button keeps the keyboard focus.
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={disabled}
      onClick={() => {
        if (!disabled) onClick();
      }}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-2xl text-ink transition ${disabled ? 'cursor-not-allowed opacity-40' : 'hover:bg-haze'}`}
    >
      {children}
    </button>
  );
}
