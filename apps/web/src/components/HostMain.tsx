'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/**
 * The dashboard frame. The game control page fills exactly one screen (on wide screens): the
 * whole width, and the height too, so its buttons never scroll away. On a screen too short for it
 * the page scrolls as a whole instead of cutting anything off. The other pages are narrow and
 * scroll as usual.
 */
export function HostShell({ children }: { children: ReactNode }) {
  const game = usePathname().startsWith('/games/');
  return (
    <div
      className={`flex min-h-screen flex-col ${game ? 'lg:h-dvh lg:min-h-0 lg:overflow-y-auto' : ''}`}
    >
      {children}
    </div>
  );
}

export function HostMain({ children }: { children: ReactNode }) {
  const game = usePathname().startsWith('/games/');
  return (
    <main
      id="main"
      tabIndex={-1}
      className={`mx-auto w-full flex-1 px-4 sm:px-6 ${game ? 'flex max-w-none flex-col pt-5 pb-3' : 'max-w-6xl pt-8 pb-10'}`}
    >
      {children}
    </main>
  );
}
