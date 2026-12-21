'use client';

import { useState, type ReactNode } from 'react';
import { tell } from '@/components/Dialog';
import { ExpandIcon, MonitorIcon, TrophyIcon, UsersIcon } from '@/components/Icons';
import { api } from '@/lib/api';
import type { GameSnapshot } from '@/lib/types';

const BOARDS = [
  { id: 'NONE', name: 'המשחק', Icon: MonitorIcon },
  { id: 'TOP10', name: '10 המובילים', Icon: TrophyIcon },
  { id: 'ALL', name: 'כל השחקנים', Icon: UsersIcon },
] as const;

const LANGS = [
  { id: 'he', name: 'עברית', letters: 'א' },
  { id: 'en', name: 'English', letters: 'A' },
] as const;

/**
 * Everything about the participants' screen in one place: what it shows now (the screen page
 * itself, scaled down), the button that opens it, and what to put on it. Closed until the admin
 * approves the game. `tall` = nothing under it, so the picture takes the whole width.
 */
export function ScreenPanel({
  game,
  allowed,
  tall,
}: {
  game: GameSnapshot;
  allowed: boolean;
  tall: boolean;
}) {
  const [large, setLarge] = useState(false);
  const [busy, setBusy] = useState(false);

  async function change(path: string, body: unknown) {
    setBusy(true);
    try {
      await api(`/api/games/${game.id}/${path}`, { method: 'PUT', body });
    } catch (e) {
      await tell({
        title: 'המסך לא התעדכן',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    } finally {
      setBusy(false);
    }
  }

  const openButton =
    'flex min-h-14 flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-center text-sm leading-tight font-medium transition';
  const opens = (
    <>
      <MonitorIcon className="shrink-0 text-2xl" />
      הצגת המסך למשתתפים בחלון חדש
    </>
  );
  const preview = (
    <iframe
      src={`/screen/${game.id}`}
      title="תצוגה מקדימה של המסך של המשתתפים"
      className="pointer-events-none block aspect-video w-full border-0"
      tabIndex={-1}
    />
  );
  return (
    <section aria-label="המסך של המשתתפים" className="flex shrink-0 flex-col gap-2">
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 className="font-display">המסך של המשתתפים</h2>
        {allowed && (
          <button
            type="button"
            aria-expanded={large}
            onClick={() => setLarge(!large)}
            className="flex min-h-11 items-center gap-1.5 rounded-xl px-2 text-sm text-violet hover:bg-white"
          >
            <ExpandIcon />
            {large ? 'הקטנת התצוגה' : 'הגדלת התצוגה'}
          </button>
        )}
      </div>

      <div className={`flex gap-3 ${tall ? 'flex-col' : ''}`}>
        <div
          className={`aspect-video overflow-hidden rounded-2xl bg-midnight ${tall ? 'w-full' : 'w-[56%] shrink-0'}`}
        >
          {!allowed ? (
            <p className="flex h-full flex-col items-center justify-center gap-2 p-3 text-center text-sm text-white">
              <span className="text-2xl" aria-hidden="true">
                🔒
              </span>
              המסך ייפתח אחרי אישור המשחק
            </p>
          ) : (
            !large && preview
          )}
        </div>
        {allowed ? (
          <a
            href={`/screen/${game.id}`}
            target="_blank"
            rel="noreferrer"
            className={`${openButton} bg-midnight text-white hover:bg-midnight-2`}
          >
            {opens}
          </a>
        ) : (
          <button
            type="button"
            disabled
            className={`${openButton} cursor-not-allowed bg-mist-2 text-ink-soft`}
          >
            {opens}
          </button>
        )}
      </div>

      {allowed && (
        <div className="flex gap-2">
          {game.mode === 'QUIZ' && (
            <div
              role="group"
              aria-label="מה המשתתפים רואים במסך"
              className="flex min-w-0 flex-[3] gap-1 rounded-2xl bg-white p-1"
            >
              {BOARDS.map(({ id, name, Icon }) => (
                <Choice
                  key={id}
                  on={game.screenBoard === id}
                  disabled={busy}
                  icon={<Icon />}
                  onClick={() => void change('board', { board: id })}
                >
                  {name}
                </Choice>
              ))}
            </div>
          )}
          <div
            role="group"
            aria-label="שפת המסך"
            className="flex min-w-0 flex-[2] gap-1 rounded-2xl bg-white p-1"
          >
            {LANGS.map(({ id, name, letters }) => (
              <Choice
                key={id}
                on={(game.screenLang ?? 'he') === id}
                disabled={busy}
                icon={letters}
                onClick={() => void change('language', { lang: id })}
              >
                {name}
              </Choice>
            ))}
          </div>
        </div>
      )}

      {large && allowed && (
        <div className="dialog-pop fixed bottom-4 left-[64px] z-40 w-[min(1000px,calc(100vw-80px))] overflow-hidden rounded-2xl bg-midnight text-white shadow-[0_18px_50px_rgba(22,15,51,0.5)] ring-1 ring-white/10">
          <div className="flex items-center justify-between ps-4 pe-2">
            <span className="text-sm">כך נראה המסך של המשתתפים</span>
            <button
              type="button"
              onClick={() => setLarge(false)}
              className="min-h-11 rounded-full px-4 text-sm hover:bg-white/15"
            >
              ✕ סגירת התצוגה הגדולה
            </button>
          </div>
          {preview}
        </div>
      )}
    </section>
  );
}

/** One choice out of a few: an icon (or letters) with its name under it. */
function Choice({
  on,
  disabled,
  icon,
  onClick,
  children,
}: {
  on: boolean;
  disabled: boolean;
  icon: ReactNode;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-12 min-w-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-xs leading-tight transition ${on ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
    >
      <span aria-hidden="true" className="flex h-5 items-center text-lg font-bold">
        {icon}
      </span>
      {children}
    </button>
  );
}
