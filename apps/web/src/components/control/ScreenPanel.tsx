'use client';

import { useState } from 'react';
import { tell } from '@/components/Dialog';
import { ButtonLink, Card } from '@/components/ui';
import { api } from '@/lib/api';
import type { GameSnapshot } from '@/lib/types';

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

  const select =
    'min-h-11 w-full min-w-0 rounded-full border-2 border-lilac-line bg-white px-3 text-sm text-ink disabled:opacity-60';
  const preview = (
    <iframe
      src={`/screen/${game.id}`}
      title="תצוגה מקדימה של המסך של המשתתפים"
      className="pointer-events-none block aspect-video w-full border-0"
      tabIndex={-1}
    />
  );
  return (
    <Card className="flex shrink-0 flex-col gap-2 !p-3">
      <div className="flex min-h-11 items-center justify-between gap-2 ps-2">
        <h2 className="font-display">המסך של המשתתפים</h2>
        {allowed && (
          <button
            type="button"
            aria-expanded={large}
            onClick={() => setLarge(!large)}
            className="min-h-11 rounded-full px-3 text-sm text-violet hover:bg-mist"
          >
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
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
          {allowed ? (
            <ButtonLink
              newTab
              href={`/screen/${game.id}`}
              tone="dark"
              className="flex-1 !rounded-2xl !px-3 text-center leading-tight"
            >
              פתיחת המסך למשתתפים
            </ButtonLink>
          ) : (
            <button
              type="button"
              disabled
              className="font-display min-h-11 flex-1 cursor-not-allowed rounded-2xl bg-mist-2 px-3 leading-tight text-ink-soft"
            >
              🔒 פתיחת המסך למשתתפים
            </button>
          )}
          <p className="text-center text-xs text-ink-soft">
            {allowed ? 'נפתח בחלון חדש, להקרנה' : 'אפשר לפתוח רק אחרי האישור'}
          </p>
        </div>
      </div>

      {allowed && (
        <div className="flex gap-2">
          {game.mode === 'QUIZ' && (
            <label className="flex min-w-0 flex-[2] flex-col gap-0.5 text-xs text-ink-soft">
              <span className="ps-3">מה להציג במסך</span>
              <select
                value={game.screenBoard}
                disabled={busy}
                onChange={(e) => void change('board', { board: e.target.value })}
                className={select}
              >
                <option value="NONE">המשחק</option>
                <option value="TOP10">10 המובילים</option>
                <option value="ALL">כל המשתתפים</option>
              </select>
            </label>
          )}
          <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-xs text-ink-soft">
            <span className="ps-3">שפת המסך</span>
            <select
              value={game.screenLang ?? 'he'}
              disabled={busy}
              onChange={(e) => void change('language', { lang: e.target.value })}
              className={select}
            >
              <option value="he">עברית</option>
              <option value="en">English</option>
            </select>
          </label>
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
    </Card>
  );
}
