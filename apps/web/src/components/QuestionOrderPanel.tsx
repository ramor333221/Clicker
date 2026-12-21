'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { PartRow } from './Parts';

type Item = {
  id: string;
  position: number;
  quizPosition: number;
  text: string;
  practice: boolean;
  survey: boolean;
  /** Set when this question opens a part; the part moves with it. */
  part: { title: string; theme: string } | null;
};

/**
 * In the waiting room: the host arranges the questions for this game (move, shuffle, or back to
 * the quiz's order). The quiz itself is not changed. The practice question, if any, stays first.
 * Each change is saved at once.
 */
export function QuestionOrderPanel({
  gameId,
  onChange,
}: {
  gameId: string;
  onChange?: () => void;
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ questions: Item[] }>(`/api/games/${gameId}/order`).then(
      (r) => setItems(r.questions),
      (e: Error) => setError(e.message),
    );
  }, [gameId]);

  if (!items) return null;
  const fixed = items[0]?.practice ? 1 : 0; // the practice question can't move
  const custom = items.some((q, i) => q.quizPosition !== i + 1);

  async function save(next: Item[]) {
    const before = items;
    setItems(next.map((q, i) => ({ ...q, position: i + 1 })));
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ questions: Item[] }>(`/api/games/${gameId}/order`, {
        method: 'PUT',
        body: { order: next.map((q) => q.id) },
      });
      setItems(r.questions);
      onChange?.();
    } catch (e) {
      setItems(before);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (!items || j < fixed || j >= items.length) return;
    const c = [...items];
    [c[i], c[j]] = [c[j]!, c[i]!];
    void save(c);
  }

  /**
   * Mixes the questions inside each part: the question that opens a part stays at its head, so
   * the parts keep their place and their dividers.
   */
  function shuffle() {
    if (!items) return;
    const out: Item[] = [];
    let block: Item[] = [];
    const flush = () => {
      for (let i = block.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [block[i], block[j]] = [block[j]!, block[i]!];
      }
      out.push(...block);
      block = [];
    };
    items.forEach((q, i) => {
      if (i < fixed) out.push(q);
      else if (q.part) {
        flush();
        out.push(q);
      } else block.push(q);
    });
    flush();
    void save(out);
  }

  function reset() {
    if (!items) return;
    void save([...items].sort((a, b) => a.quizPosition - b.quizPosition));
  }

  const small =
    'min-h-11 rounded-full px-3 py-1.5 text-sm transition hover:bg-mist-2 disabled:opacity-40 disabled:hover:bg-transparent';
  return (
    <div className="min-w-0 rounded-[28px] border-2 border-mist-2 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex min-h-11 items-center gap-2 font-medium"
          aria-expanded={open}
        >
          <span aria-hidden="true" className={`inline-block transition ${open ? 'rotate-90' : ''}`}>
            ◂
          </span>
          סדר השאלות במשחק
          {custom && (
            <span className="rounded-full bg-sun/40 px-2.5 py-0.5 text-xs">סדר מותאם</span>
          )}
        </button>
        <span className="flex-1" />
        {items.length - fixed > 1 && (
          <button
            type="button"
            className={`${small} text-violet`}
            onClick={shuffle}
            disabled={busy}
          >
            🔀 ערבוב
          </button>
        )}
        {custom && (
          <button
            type="button"
            className={`${small} text-ink-soft`}
            onClick={reset}
            disabled={busy}
          >
            ↺ הסדר המקורי
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      {open && (
        <>
          <p className="mt-2 text-sm text-ink-soft">
            הסדר נשמר רק למשחק הזה; החידון עצמו לא משתנה.
            {items.some((q) => q.part)
              ? ' כל חלק זז עם השאלה שפותחת אותו; הערבוב נעשה בתוך כל חלק.'
              : ''}
            {fixed ? ' שאלת הניסיון נשארת ראשונה.' : ''}
          </p>
          <ol className="mt-3 flex max-h-80 flex-col gap-1.5 overflow-y-auto pe-1">
            {items.map((q, i) => (
              <li key={q.id} className="flex min-w-0 flex-col gap-1.5">
                {q.part && (
                  <PartRow
                    title={q.part.title}
                    theme={q.part.theme}
                    number={items.slice(0, i + 1).filter((x) => x.part).length}
                  />
                )}
                <div className="flex min-w-0 items-center gap-2 rounded-2xl bg-mist px-2 transition-all">
                  <span className="font-display my-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-haze text-sm">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm" dir="auto">
                    {q.text}
                  </span>
                  {q.practice && (
                    <span className="shrink-0 rounded-full bg-sun/40 px-2 py-0.5 text-xs">
                      ניסיון
                    </span>
                  )}
                  {q.survey && (
                    <span className="shrink-0 rounded-full bg-mint/40 px-2 py-0.5 text-xs">
                      סקר
                    </span>
                  )}
                  {i >= fixed && (
                    <span className="flex shrink-0">
                      <button
                        type="button"
                        className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white disabled:opacity-30"
                        onClick={() => move(i, -1)}
                        disabled={busy || i === fixed}
                        aria-label={`הזזת שאלה ${i + 1} למעלה`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="flex h-11 w-11 items-center justify-center rounded-full hover:bg-white disabled:opacity-30"
                        onClick={() => move(i, 1)}
                        disabled={busy || i === items.length - 1}
                        aria-label={`הזזת שאלה ${i + 1} למטה`}
                      >
                        ↓
                      </button>
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
