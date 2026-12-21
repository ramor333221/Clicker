'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { ask } from '@/components/Dialog';

/**
 * While `dirty`, leaving the page asks first: closing or reloading the tab gets the browser's own
 * warning, and a link inside the app opens our dialog ("leave without saving?").
 */
export function useUnsavedGuard(dirty: boolean): void {
  const router = useRouter();
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [dirty]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || e.defaultPrevented || e.button !== 0) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]');
      if (
        !(a instanceof HTMLAnchorElement) ||
        a.target === '_blank' ||
        a.hasAttribute('download')
      ) {
        return;
      }
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      e.preventDefault();
      e.stopPropagation();
      void ask({
        title: 'יש שינויים שלא נשמרו',
        message: 'אם תצאו עכשיו, השינויים יאבדו. לצאת בלי לשמור?',
        confirmText: 'יציאה בלי שמירה',
        danger: true,
      }).then((leave) => {
        if (!leave) return;
        dirtyRef.current = false;
        router.push(url.pathname + url.search + url.hash);
      });
    };
    // Capture: before Next's own link handler navigates.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [router]);
}
