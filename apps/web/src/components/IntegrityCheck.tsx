'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import type { Integrity } from '@/lib/types';
import { CheckBurst } from './CheckBurst';
import { Button, Card } from './ui';

/**
 * Score integrity: compares every saved score with a fresh sum of the answers and with a replay
 * of the game's audit log. If they disagree, the host can rebuild the scores from the answers.
 */
export function IntegrityCheck({
  gameId,
  onRepaired,
}: {
  gameId: string;
  onRepaired?: () => void;
}) {
  const [result, setResult] = useState<Integrity | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(repair: boolean) {
    setBusy(true);
    setError(null);
    try {
      const r = await api<Integrity>(
        `/api/games/${gameId}/integrity${repair ? '/repair' : ''}`,
        repair ? { method: 'POST' } : {},
      );
      setResult(r);
      if (repair && r.ok) onRepaired?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-display text-lg">בדיקת תקינות הניקוד</h2>
      <p className="text-sm text-ink-soft">
        משווה את הניקוד השמור של כל משתתף לחישוב מחדש מהתשובות ומיומן האירועים.
      </p>
      {result?.ok && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-2xl bg-mint/25 px-3 py-2 text-sm"
        >
          <CheckBurst size={24} />
          הניקוד תקין ({result.participants} משתתפים)
        </p>
      )}
      {result && !result.ok && (
        <div className="flex flex-col gap-2 rounded-2xl bg-[#FFF1EE] p-3 text-sm">
          <p className="text-danger">נמצאו {result.mismatches.length} אי־התאמות:</p>
          <ul className="flex flex-col gap-1">
            {result.mismatches.slice(0, 8).map((m) => (
              <li key={m.participantId} dir="auto">
                {m.name}: שמור {m.saved.score}, מהתשובות {m.answers.score}, מהיומן {m.log.score}
              </li>
            ))}
          </ul>
          <Button tone="danger" disabled={busy} onClick={() => run(true)}>
            חישוב מחדש מהתשובות
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <Button tone="ghost" disabled={busy} onClick={() => run(false)}>
        {busy ? 'בודקים…' : 'הרצת בדיקה'}
      </Button>
    </Card>
  );
}
