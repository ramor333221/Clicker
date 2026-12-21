'use client';

import { useEffect, type RefObject } from 'react';

const FOCUSABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

/**
 * Keeps Tab inside an open dialog, and gives the focus back to where it was when it closes. Call it
 * before the effect that focuses a field in the dialog, so it can note what had the focus. With
 * `giveBack` off, the caller returns the focus itself.
 */
export function useDialogFocus(box: RefObject<HTMLElement | null>, giveBack = true) {
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = all[0];
      const last = all[all.length - 1];
      if (!first || !last) return;
      const at = document.activeElement;
      const outside = !box.current.contains(at);
      if (e.shiftKey ? at === first || outside : at === last || outside) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (giveBack && opener?.isConnected) opener.focus();
    };
  }, [box, giveBack]);
}
