'use client';

import { ask, tell } from './Dialog';
import { useState } from 'react';
import { api } from '@/lib/api';
import { ADMIN_CHANGED_EVENT, useMe } from '@/lib/me';
import { TrashIcon } from './Icons';

/**
 * The admin deletes a game with its answers and results. Shown to the admin only. A running game
 * is cut off at once.
 */
export function DeleteGameButton({
  id,
  title,
  running,
  onDeleted,
  compact = false,
}: {
  id: string;
  title: string;
  running: boolean;
  onDeleted: () => void;
  compact?: boolean;
}) {
  const isAdmin = useMe()?.isAdmin === true;
  const [busy, setBusy] = useState(false);
  if (!isAdmin) return null;

  async function remove() {
    const ok = await ask({
      title: `למחוק את המשחק "${title}"?`,
      message: `כל התשובות והתוצאות יימחקו.${running ? ' המשחק עדיין פתוח: המתקשרים בו ינותקו ממנו.' : ''} אי אפשר לבטל.`,
      confirmText: 'מחיקה',
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/api/admin/games/${id}`, { method: 'DELETE' });
      window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
      onDeleted();
    } catch (e) {
      void tell({
        title: 'המחיקה לא הצליחה',
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
      setBusy(false);
    }
  }

  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void remove();
      }}
      disabled={busy}
      title="מחיקת המשחק"
      aria-label={compact ? `מחיקת המשחק ${title}` : undefined}
      className={`inline-flex items-center gap-1.5 rounded-full text-danger transition hover:bg-[#FFF1EE] disabled:opacity-50 ${compact ? 'h-11 w-11 justify-center text-lg' : 'min-h-11 border-2 border-danger-line bg-white px-4 py-2'}`}
    >
      <TrashIcon />
      {!compact && 'מחיקת משחק'}
    </button>
  );
}
