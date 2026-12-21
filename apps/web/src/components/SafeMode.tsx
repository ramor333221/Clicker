'use client';

import { ask, tell } from './Dialog';
import { useEffect, useState } from 'react';
import { api, SAFE_MODE_EVENT } from '@/lib/api';
import { useMe } from '@/lib/me';

/** Switches safe mode and tells every part of the page that shows it. */
export async function setSafeMode(on: boolean): Promise<void> {
  const r = await api<{ on: boolean }>('/api/system/safe-mode', { method: 'PUT', body: { on } });
  window.dispatchEvent(new CustomEvent(SAFE_MODE_EVENT, { detail: r.on }));
}

/** Whether safe mode is on: read once, then kept up to date by switches and refusals. */
export function useSafeMode(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    api<{ on: boolean }>('/api/system/safe-mode').then(
      (r) => setOn(r.on),
      () => undefined,
    );
    const listen = (e: Event) => setOn(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener(SAFE_MODE_EVENT, listen);
    return () => window.removeEventListener(SAFE_MODE_EVENT, listen);
  }, []);
  return on;
}

/**
 * Shown across the top while safe mode is on: the phone line is closed and the dashboard is
 * read-only. The admin switches it off here.
 */
export function SafeModeBanner() {
  const on = useSafeMode();
  const isAdmin = useMe()?.isAdmin === true;
  const [busy, setBusy] = useState(false);
  if (!on) return null;

  async function off() {
    const ok = await ask({
      title: 'לכבות את המצב הבטוח?',
      message: 'הקו ייפתח שוב למתקשרים.',
      confirmText: 'כיבוי',
    });
    if (!ok) return;
    setBusy(true);
    await setSafeMode(false).catch(() => undefined);
    setBusy(false);
  }

  return (
    <div
      role="alert"
      className="mx-auto mt-4 flex w-[calc(100%-2rem)] max-w-6xl flex-wrap items-center justify-between gap-3 rounded-3xl bg-danger px-6 py-3 text-white shadow-[0_6px_24px_rgba(200,60,40,0.25)]"
    >
      <span>
        <strong>מצב בטוח פעיל.</strong> הקו סגור למתקשרים, ואי אפשר לשנות דבר בלוח הבקרה.
      </span>
      {isAdmin && (
        <button
          onClick={() => void off()}
          disabled={busy}
          className="min-h-11 rounded-full bg-white px-4 py-1.5 text-sm font-medium text-danger transition hover:scale-105 disabled:opacity-60"
        >
          כיבוי מצב בטוח
        </button>
      )}
    </div>
  );
}

/** The nav's switch for turning safe mode on in an emergency. */
export function SafeModeSwitch() {
  const on = useSafeMode();
  if (on) return null;

  async function turnOn() {
    const ok = await ask({
      title: 'להפעיל מצב בטוח?',
      message: 'הקו ייסגר מיד לכל המתקשרים, ולוח הבקרה יהיה לקריאה בלבד עד שתכבו אותו.',
      confirmText: 'הפעלה',
      danger: true,
    });
    if (!ok) return;
    await setSafeMode(true).catch(
      (e: Error) => void tell({ title: 'לא הצליח', message: e.message, tone: 'danger' }),
    );
  }

  return (
    <button
      onClick={() => void turnOn()}
      title="סוגר את הקו ומקפיא את לוח הבקרה"
      className="min-h-11 rounded-full px-4 py-2 text-sm text-danger hover:bg-[#FFF1EE]"
    >
      מצב בטוח
    </button>
  );
}
