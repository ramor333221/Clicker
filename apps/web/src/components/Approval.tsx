'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { ADMIN_CHANGED_EVENT, useMe } from '@/lib/me';
import type { GameSnapshot } from '@/lib/types';
import { ContactLine } from './Contact';
import { TRIAL_LINE, TrialButton } from './Trial';
import { Button } from './ui';

const day = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium' });

type Approval = Pick<GameSnapshot, 'approval' | 'approvedUntil' | 'trialUntil'>;

/** Callers may join and the host may run the game: approved, and the 30 days have not run out. */
export function isPlayable(g: Approval, now: number = Date.now()): boolean {
  return (
    g.approval === 'APPROVED' &&
    (g.approvedUntil === null || new Date(g.approvedUntil).getTime() > now)
  );
}

/** Until when an approved game may be played, for a small label; null when there is no limit. */
export function approvalLabel(g: Approval): string | null {
  if (g.trialUntil) return 'משחק ניסיון';
  if (g.approval === 'PENDING') return 'ממתין לאישור';
  if (g.approval === 'REJECTED') return 'נדחה';
  if (!g.approvedUntil) return null;
  return isPlayable(g) ? `מאושר עד ${day.format(new Date(g.approvedUntil))}` : 'פג תוקף האישור';
}

/**
 * Shown on a game that cannot run yet: it waits for the admin, or its approval ran out. The admin
 * approves it right here; the page picks up the change on its next update.
 */
export function ApprovalNotice({ game }: { game: Pick<GameSnapshot, 'id' | 'quizId'> & Approval }) {
  const isAdmin = useMe()?.isAdmin === true;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const expired = game.approval === 'APPROVED';

  async function approve() {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/admin/games/${game.id}/approve`, { method: 'POST' });
      window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between shrink-0 gap-x-3 gap-y-1 rounded-3xl border-2 border-sun bg-[#FFF8E6] px-5 py-2"
    >
      <span>
        <strong>{expired ? 'תוקף האישור של המשחק פג.' : 'המשחק ממתין לאישור המנהל.'}</strong>{' '}
        {expired
          ? 'עד שהמנהל יחדש אותו, המתקשרים לא יוכלו להצטרף ואי אפשר להמשיך.'
          : 'עד לאישור, המתקשרים לא יוכלו להצטרף עם הקוד. הדף יתעדכן לבד כשיאושר.'}
        {err && <span className="block text-danger">{err}</span>}
        {!isAdmin && <ContactLine className="mt-1 !text-start" />}
      </span>
      <span className="flex flex-wrap items-center gap-3">
        <span className="hidden text-sm text-ink-soft min-[1340px]:inline">
          בינתיים אפשר לנסות: {TRIAL_LINE}
        </span>
        <TrialButton quizId={game.quizId} />
      </span>
      {isAdmin && (
        <Button tone="mint" disabled={busy} onClick={() => void approve()}>
          {expired ? 'חידוש ל-30 יום' : '✓ אישור ל-30 יום'}
        </Button>
      )}
    </div>
  );
}
