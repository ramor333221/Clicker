'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import { Logo } from './Logo';
import { SafeModeSwitch } from './SafeMode';

const links = [
  { href: '/quizzes', label: 'החידונים שלי' },
  { href: '/callers', label: 'מתקשרים' },
  { href: '/history', label: 'היסטוריה' },
];

export function Nav() {
  const path = usePathname();
  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign('/login');
  }
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 pt-6">
      <Link href="/quizzes" aria-label="קליקרים">
        <Logo />
      </Link>
      <nav className="flex items-center gap-1 rounded-full bg-white p-1.5 shadow-[0_6px_24px_rgba(75,50,184,0.10)]">
        {links.map((l) => {
          const on = path.startsWith(l.href);
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded-full px-4 py-2 text-sm font-medium transition ${on ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
            >
              {l.label}
            </Link>
          );
        })}
        <SafeModeSwitch />
        <button
          onClick={logout}
          className="rounded-full px-4 py-2 text-sm text-ink-soft hover:bg-mist-2"
        >
          יציאה
        </button>
      </nav>
    </header>
  );
}
