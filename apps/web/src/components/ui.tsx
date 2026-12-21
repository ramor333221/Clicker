import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import type { GameStatus } from '@/lib/types';

type Tone = 'primary' | 'sun' | 'mint' | 'ghost' | 'danger' | 'dark';

const tones: Record<Tone, string> = {
  primary: 'bg-violet text-white hover:bg-violet-deep shadow-[0_6px_0_#4B32B8]',
  sun: 'bg-sun text-midnight hover:brightness-105 shadow-[0_6px_0_#C9962A]',
  mint: 'bg-mint text-midnight hover:brightness-105 shadow-[0_6px_0_#1FA88A]',
  ghost: 'bg-white text-ink border-2 border-lilac-line hover:bg-mist-2',
  danger: 'bg-white text-danger border-2 border-danger-line hover:bg-[#FFF1EE]',
  dark: 'bg-midnight text-white hover:bg-midnight-2',
};

export function Button({
  tone = 'primary',
  big = false,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; big?: boolean }) {
  return <button {...rest} className={buttonClass(tone, big, className)} />;
}

function buttonClass(tone: Tone, big: boolean, extra: string): string {
  const size = big ? 'px-8 py-4 text-xl' : 'min-h-11 px-5 py-2.5 text-base';
  return `font-display inline-flex items-center justify-center gap-2 rounded-full transition active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 ${size} ${tones[tone]} ${extra}`;
}

/** A link that looks like a Button. */
export function ButtonLink({
  href,
  tone = 'primary',
  big = false,
  className = '',
  children,
  newTab = false,
}: {
  href: string;
  tone?: Tone;
  big?: boolean;
  className?: string;
  children: ReactNode;
  newTab?: boolean;
}) {
  const cls = buttonClass(tone, big, className);
  return newTab ? (
    <a href={href} target="_blank" rel="noopener" className={cls}>
      {children}
    </a>
  ) : (
    <Link href={href} className={cls}>
      {children}
    </Link>
  );
}

export function Card({
  children,
  className = '',
  dark = false,
}: {
  children: ReactNode;
  className?: string;
  dark?: boolean;
}) {
  const bg = dark ? 'bg-midnight text-white' : 'bg-white';
  return (
    <div
      className={`rounded-[32px] p-4 sm:p-6 shadow-[0_10px_40px_rgba(75,50,184,0.10)] ${bg} ${className}`}
    >
      {children}
    </div>
  );
}

const statusLabel: Record<GameStatus, [string, string]> = {
  LOBBY: ['ממתינים למשתתפים', 'bg-haze text-ink'],
  QUESTION_OPEN: ['שאלה פתוחה', 'bg-mint text-midnight'],
  QUESTION_CLOSED: ['שאלה נסגרה', 'bg-sun text-midnight'],
  PAUSED: ['בהפסקה', 'bg-coral text-midnight'],
  ENDED: ['הסתיים', 'bg-mist-2 text-ink-soft'],
};

export function StatusPill({ status }: { status: GameStatus }) {
  const [label, cls] = statusLabel[status];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium ${cls}`}
    >
      {status === 'QUESTION_OPEN' && (
        <span className="animate-pulse-dot h-2 w-2 rounded-full bg-midnight" />
      )}
      {label}
    </span>
  );
}

export function ModePill({ mode }: { mode: 'QUIZ' | 'POLL' }) {
  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-medium ${mode === 'QUIZ' ? 'bg-lilac/40 text-ink' : 'bg-mint/40 text-ink'}`}
    >
      {mode === 'QUIZ' ? 'חידון' : 'סקר'}
    </span>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-2xl border-2 border-danger-line bg-[#FFF1EE] px-4 py-3 text-danger"
    >
      {children}
    </p>
  );
}

export function Spinner() {
  return (
    <div className="flex justify-center py-16" role="status">
      <span className="sr-only">טוען…</span>
      <span
        aria-hidden="true"
        className="animate-hop font-display flex h-12 w-12 items-center justify-center rounded-2xl bg-sun text-2xl"
      >
        1
      </span>
    </div>
  );
}
