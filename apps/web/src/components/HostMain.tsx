'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { isEditor } from '@/lib/is-editor';
import { OwnerFooter } from './OwnerFooter';

/**
 * The dashboard frame. The game control page and the quiz editor fill exactly one screen (on wide screens): the
 * whole width, and the height too, so its buttons never scroll away. On a screen too short for it
 * the page scrolls as a whole instead of cutting anything off. The other pages are narrow and
 * scroll as usual.
 */
export function HostShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const oneScreen = path.startsWith('/games/') || isEditor(path);
  return (
    <div
      className={`flex min-h-screen flex-col ${oneScreen ? 'lg:h-dvh lg:min-h-0 lg:overflow-y-auto' : ''}`}
    >
      {children}
    </div>
  );
}

/** In the editor, on wide screens, the footer's links are in the side menu. */
export function HostFooter() {
  return <OwnerFooter className={`pb-4 ${isEditor(usePathname()) ? 'lg:hidden' : ''}`} />;
}

export function HostMain({ children }: { children: ReactNode }) {
  const path = usePathname();
  const game = path.startsWith('/games/');
  const editor = isEditor(path);
  return (
    <main
      id="main"
      tabIndex={-1}
      className={`mx-auto w-full flex-1 px-4 sm:px-6 ${editor ? 'flex min-h-0 max-w-none flex-col py-3' : game ? 'flex max-w-none flex-col pt-5 pb-3' : 'max-w-6xl pt-8 pb-10'}`}
    >
      {children}
    </main>
  );
}
