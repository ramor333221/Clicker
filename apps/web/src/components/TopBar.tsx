'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { HomeIcon } from './Icons';
import { Logo, LogoMark } from './Logo';
import { AccountChip } from './Nav';
import { SideMenu } from './SideMenu';

/**
 * The bar over the one-screen pages. Only for moving around: menu, home and account together in a
 * dark group, the logo at the other end. What the page itself does never sits here; `children` (in
 * the middle) say what is open. `menu` are the page's own rare actions, inside the menu.
 */
export function TopBar({ menu, children }: { menu?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2">
      <div className="flex items-center gap-1 rounded-2xl bg-midnight p-1 text-white shadow-[0_6px_20px_rgba(22,15,51,0.25)]">
        <SideMenu>{menu}</SideMenu>
        <Link
          href="/quizzes"
          title="דף הבית"
          className="relative flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium whitespace-nowrap transition hover:bg-white/15"
        >
          <HomeIcon className="text-lg text-sun" /> <span className="max-xl:sr-only">דף הבית</span>
        </Link>
        <span aria-hidden="true" className="h-6 w-px bg-white/25" />
        <AccountChip dark />
      </div>
      <div className="min-w-0 flex-1 basis-56">{children}</div>
      <Link href="/quizzes" aria-label="Clicker, לדף הבית" className="shrink-0">
        <span className="hidden xl:inline">
          <Logo size={36} />
        </span>
        <span className="xl:hidden">
          <LogoMark size={44} />
        </span>
      </Link>
    </header>
  );
}
