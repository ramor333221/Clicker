'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { api } from '@/lib/api';
import { isOneScreen } from '@/lib/one-screen';
import { renameMe, useAdminSummary, useMe } from '@/lib/me';
import { askText, tell } from './Dialog';
import { ClockIcon, HelpIcon, ListIcon, ShieldIcon, UsersIcon } from './Icons';
import { Logo } from './Logo';
import { SafeModeSwitch } from './SafeMode';

const links = [
  { href: '/quizzes', label: 'החידונים שלי', Icon: ListIcon },
  { href: '/callers', label: 'מתקשרים', Icon: UsersIcon },
  { href: '/history', label: 'היסטוריה', Icon: ClockIcon },
  { href: '/help', label: 'עזרה', Icon: HelpIcon },
];

/** The bar at the top. The one-screen pages need all of it: there the menu is a side panel. */
export function Nav() {
  const path = usePathname();
  if (isOneScreen(path)) return null;
  return (
    <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 pt-6 sm:px-6">
      <Link href="/quizzes" aria-label="Clicker, לדף הבית">
        <Logo />
      </Link>
      <nav
        aria-label="תפריט ראשי"
        className="flex flex-wrap items-center gap-1 rounded-[30px] bg-white p-1.5 whitespace-nowrap shadow-[0_6px_24px_rgba(75,50,184,0.10)]"
      >
        <NavItems />
      </nav>
    </header>
  );
}

/** The links to the other pages, safe mode, the user's name and logout. */
export function NavItems() {
  const path = usePathname();
  const me = useMe();
  const isAdmin = me?.isAdmin === true;
  const waiting = useAdminSummary(isAdmin)?.total ?? 0;
  async function logout() {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign('/login');
  }
  return (
    <>
      {links.map((l) => {
        const on = path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={on ? 'page' : undefined}
            className={`flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium whitespace-nowrap transition ${on ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
          >
            <l.Icon />
            {l.label}
          </Link>
        );
      })}
      {isAdmin && (
        <Link
          href="/admin"
          aria-current={path.startsWith('/admin') ? 'page' : undefined}
          className={`relative flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium transition ${path.startsWith('/admin') ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
        >
          <ShieldIcon />
          ניהול
          {waiting > 0 && (
            <span className="absolute -top-1 -left-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1 text-xs font-bold text-white">
              {waiting}
              <span className="sr-only"> ממתינים לאישור</span>
            </span>
          )}
        </Link>
      )}
      {isAdmin && <SafeModeSwitch />}
      {me && <UserChip name={me.name} email={me.email} isAdmin={isAdmin} />}
      <button
        onClick={logout}
        className="min-h-11 rounded-full px-4 py-2 text-sm text-ink-soft hover:bg-mist-2"
      >
        יציאה
      </button>
    </>
  );
}

/** The logged-in user, for a page that has no menu bar. */
export function AccountChip({ dark = false }: { dark?: boolean }) {
  const me = useMe();
  return me && <UserChip name={me.name} email={me.email} isAdmin={me.isAdmin} dark={dark} />;
}

/**
 * Who is logged in: a coloured initial and the name. Click to change the name. `dark` is for
 * the one-screen pages' dark bar, with only the initial on narrower screens.
 */
function UserChip({
  name,
  email,
  isAdmin,
  dark = false,
}: {
  name: string | null;
  email: string;
  isAdmin: boolean;
  dark?: boolean;
}) {
  const shown = name ?? email;
  const initial = shown.trim().charAt(0).toUpperCase();

  async function edit() {
    const next = await askText({
      title: name ? 'שינוי השם שלך' : 'מה השם שלך?',
      message: 'השם יוצג במקום האימייל.',
      label: email,
      initial: name ?? '',
      minLength: 2,
      tooShort: 'השם צריך להיות באורך 2 תווים לפחות',
      confirmText: 'שמירה',
      tone: 'info',
    });
    if (next === null) return;
    try {
      await renameMe(next.trim());
    } catch (e) {
      await tell({
        title: 'השם לא נשמר',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    }
  }

  return (
    <button
      type="button"
      onClick={() => void edit()}
      className={`relative flex min-h-11 min-w-11 items-center justify-center gap-2 py-1 text-sm transition ${dark ? 'rounded-xl px-1 hover:bg-white/15 xl:px-3' : 'ms-1 rounded-full bg-mist ps-1 pe-3 hover:bg-mist-2'}`}
      title={`${isAdmin ? 'מנהל המערכת · ' : ''}לחיצה לשינוי השם`}
    >
      <span
        aria-hidden="true"
        className={`font-display flex h-7 w-7 items-center justify-center rounded-full text-sm ${dark ? 'bg-sun text-midnight' : isAdmin ? 'bg-midnight text-sun' : 'bg-violet text-white'}`}
      >
        {initial}
      </span>
      <span className={`max-w-40 truncate ${dark ? 'max-xl:sr-only' : ''}`} dir="auto">
        שלום, {shown}
        <span className="sr-only">, שינוי השם</span>
      </span>
    </button>
  );
}
