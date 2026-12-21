'use client';

import { ask } from '@/components/Dialog';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, ButtonLink, Card, ErrorNote, ModePill, Spinner } from '@/components/ui';
import { approvalLabel } from '@/components/Approval';
import { TrialButton } from '@/components/Trial';
import { TrashIcon } from '@/components/Icons';
import { api, ApiError } from '@/lib/api';
import { formatPin } from '@/lib/config';
import type { GameSummary, QuizSummary } from '@/lib/types';

export default function QuizzesPage() {
  const router = useRouter();
  const [quizzes, setQuizzes] = useState<QuizSummary[] | null>(null);
  const [live, setLive] = useState<GameSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState<string | null>(null);

  useEffect(() => {
    api<QuizSummary[]>('/api/quizzes').then(setQuizzes, (e: Error) => setError(e.message));
    api<GameSummary[]>('/api/games').then(
      (g) => setLive(g.filter((x) => x.status !== 'ENDED')),
      () => undefined,
    );
  }, []);

  /** Deletes a quiz with all its past games and results, after asking. */
  async function remove(q: QuizSummary) {
    const ok = await ask({
      title: `למחוק את "${q.title}"?`,
      message:
        q.gameCount > 0
          ? `גם ${q.gameCount} המשחקים שלו וכל התוצאות יימחקו. אי אפשר לבטל.`
          : 'אי אפשר לבטל.',
      confirmText: 'מחיקה',
      danger: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await api(`/api/quizzes/${q.id}`, { method: 'DELETE' });
      setQuizzes((all) => all?.filter((x) => x.id !== q.id) ?? null);
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 409
          ? `יש משחק פתוח של "${q.title}". סיימו אותו קודם, ואז אפשר למחוק.`
          : e instanceof Error
            ? e.message
            : String(e),
      );
    }
  }

  async function start(quizId: string) {
    setStarting(quizId);
    try {
      const g = await api<{ id: string }>('/api/games', { method: 'POST', body: { quizId } });
      router.push(`/games/${g.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStarting(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl">החידונים שלי</h1>
          <p className="mt-1 text-ink-soft">
            בחרו חידון או סקר, הפעילו, והמשתתפים מתקשרים ומקישים.
          </p>
        </div>
        <ButtonLink href="/quizzes/new" tone="sun" big>
          + חידון חדש
        </ButtonLink>
      </div>

      {live.length > 0 && (
        <Card className="border-2 border-mint">
          <h2 className="font-display mb-3 text-xl">משחקים פעילים</h2>
          <ul className="flex flex-col gap-2">
            {live.map((g) => (
              <li
                key={g.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-[28px] bg-mist px-5 py-2"
              >
                <span className="flex flex-wrap items-center gap-3">
                  <span className="animate-pulse-dot h-2.5 w-2.5 rounded-full bg-mint" />
                  {g.title}
                  <span className="font-display text-ink-soft" dir="ltr">
                    {formatPin(g.pin)}
                  </span>
                  {g.owner && <span className="text-sm text-ink-soft">· {g.owner}</span>}
                  {approvalLabel(g) && (
                    <span className="rounded-full bg-sun/60 px-3 py-0.5 text-xs">
                      {approvalLabel(g)}
                    </span>
                  )}
                </span>
                <ButtonLink href={`/games/${g.id}`} tone="mint">
                  המשך ניהול
                  <span className="sr-only"> של {g.title}</span>
                </ButtonLink>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}
      {!quizzes && !error && <Spinner />}

      {quizzes?.length === 0 && (
        <Card className="flex flex-col items-center gap-4 py-14 text-center">
          <p className="font-display text-2xl">עוד אין חידונים</p>
          <p className="text-ink-soft">צרו את הראשון: כמה שאלות, עד ארבע תשובות לכל אחת.</p>
          <ButtonLink href="/quizzes/new" tone="sun">
            יצירת חידון
          </ButtonLink>
          <ButtonLink href="/help" tone="ghost">
            איך זה עובד? להסברים
          </ButtonLink>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {quizzes?.map((q) => (
          <Card key={q.id} className="animate-rise-in flex flex-col gap-4">
            <div className="flex items-start justify-between gap-2">
              <Link
                href={`/quizzes/${q.id}`}
                className="font-display flex min-h-11 items-center text-xl leading-snug hover:text-violet"
              >
                {q.title}
              </Link>
              <ModePill mode={q.mode} />
            </div>
            {q.owner && <p className="-mt-2 text-sm text-violet">של {q.owner}</p>}
            <p className="text-sm text-ink-soft">
              {q.questionCount} שאלות ·{' '}
              {q.gameCount === 0 ? 'עוד לא הופעל' : `הופעל ${q.gameCount} פעמים`}
            </p>
            <div className="mt-auto flex flex-wrap gap-2">
              <Button
                tone="primary"
                className="flex-1"
                disabled={starting !== null}
                onClick={() => start(q.id)}
              >
                {starting === q.id ? 'פותחים…' : '▶ הפעלה'}
                <span className="sr-only"> של {q.title}</span>
              </Button>
              {q.canTry && <TrialButton quizId={q.id} of={q.title} />}
              <ButtonLink href={`/quizzes/${q.id}`} tone="ghost">
                {q.gameCount > 0 ? 'צפייה' : 'עריכה'}
                <span className="sr-only"> של {q.title}</span>
              </ButtonLink>
              <button
                type="button"
                onClick={() => void remove(q)}
                disabled={starting !== null}
                title="מחיקת החידון"
                aria-label={`מחיקת ${q.title}`}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-danger-line bg-white text-lg text-danger transition hover:bg-[#FFF1EE] disabled:opacity-50"
              >
                <TrashIcon />
              </button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
