'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { isOneScreen } from '@/lib/one-screen';
import { OwnerFooter } from './OwnerFooter';

/**
 * The dashboard frame. The game control page and the quiz editor fill exactly one screen (on wide screens): the
 * whole width, and the height too, so its buttons never scroll away. On a screen too short for it
 * the page scrolls as a whole instead of cutting anything off. The other pages are narrow and
 * scroll as usual.
 */
export function HostShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div
      className={`flex min-h-screen flex-col ${isOneScreen(path) ? 'lg:h-dvh lg:min-h-0 lg:overflow-y-auto' : ''}`}
    >
      {children}
    </div>
  );
}

/** On the one-screen pages, on wide screens, the footer's links are in the side menu. */
export function HostFooter() {
  return <OwnerFooter className={`pb-4 ${isOneScreen(usePathname()) ? 'lg:hidden' : ''}`} />;
}

export function HostMain({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <main
      id="main"
      tabIndex={-1}
      className={`mx-auto w-full flex-1 px-4 sm:px-6 ${isOneScreen(path) ? 'flex min-h-0 max-w-none flex-col py-3' : 'max-w-6xl pt-8 pb-10'}`}
    >
      {children}
    </main>
  );
}
