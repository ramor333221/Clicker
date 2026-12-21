'use client';

import { useEffect, useState } from 'react';
import { api } from './api';
import type { AdminSummary, Me } from './types';

let cached: Promise<Me> | null = null;

/** Fired on window after the host changes their own name. */
const ME_CHANGED_EVENT = 'klk:me-changed';

/** The logged-in host, read once per page load (and again after a rename). */
export function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    const load = () => {
      cached ??= api<Me>('/api/auth/me');
      cached.then(setMe, () => {
        cached = null;
      });
    };
    load();
    window.addEventListener(ME_CHANGED_EVENT, load);
    return () => window.removeEventListener(ME_CHANGED_EVENT, load);
  }, []);
  return me;
}

/** Saves the host's own display name; every useMe on the page updates. */
export async function renameMe(name: string): Promise<void> {
  const me = await api<Me>('/api/auth/me/name', { method: 'PUT', body: { name } });
  cached = Promise.resolve(me);
  window.dispatchEvent(new Event(ME_CHANGED_EVENT));
}

/** Fired on window after the admin decides something, so the badge updates at once. */
export const ADMIN_CHANGED_EVENT = 'klk:admin-changed';

const SUMMARY_MS = 30_000;

/** What waits for the admin; null for everyone else. Refreshed every 30 seconds. */
export function useAdminSummary(isAdmin: boolean): AdminSummary | null {
  const [sum, setSum] = useState<AdminSummary | null>(null);
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    const load = () =>
      api<AdminSummary>('/api/admin/summary').then(
        (s) => alive && setSum(s),
        () => undefined,
      );
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, SUMMARY_MS);
    window.addEventListener(ADMIN_CHANGED_EVENT, load);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener(ADMIN_CHANGED_EVENT, load);
    };
  }, [isAdmin]);
  return sum;
}
