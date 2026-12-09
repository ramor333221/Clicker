'use client';

import { CreateQuizSchema, type QuizMode } from '@klikerim/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { callerPreview } from '@/lib/caller-preview';
import { KEY_COLORS } from '@/lib/config';
import type { QuizDetail } from '@/lib/types';
import { CheckBurst } from './CheckBurst';
import { KeyBadge } from './KeyBadge';
import { Button, Card, ErrorNote } from './ui';

interface Draft {
  text: string;
  options: string[];
  correctOption: number | null;
  timeLimitSec: number;
}

const blank = (mode: QuizMode): Draft => ({
  text: '',
  options: ['', ''],
  correctOption: mode === 'QUIZ' ? 1 : null,
  timeLimitSec: 20,
});

const TIME_CHOICES = [10, 15, 20, 30, 45, 60];

/**
 * Left: the questions. Middle: the one being edited. Right: what a caller will hear, on a keypad.
 * A quiz that has been played is shown read-only, with a "duplicate" button instead of save.
 */
export function QuizEditor({ initial }: { initial?: QuizDetail }) {
  const router = useRouter();
  const locked = initial?.locked ?? false;
  const [title, setTitle] = useState(initial?.title ?? '');
  const [mode, setMode] = useState<QuizMode>(initial?.mode ?? 'QUIZ');
  const [questions, setQuestions] = useState<Draft[]>(
    initial?.questions.map((q) => ({
      text: q.text,
      options: q.options,
      correctOption: q.correctOption,
      timeLimitSec: q.timeLimitSec,
    })) ?? [blank('QUIZ')],
  );
  const [sel, setSel] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);

  const q = questions[sel] ?? questions[0]!;

  function patch(p: Partial<Draft>) {
    setSaved(false);
    setQuestions((qs) => qs.map((x, i) => (i === sel ? { ...x, ...p } : x)));
  }

  function changeMode(m: QuizMode) {
    setMode(m);
    setSaved(false);
    setQuestions((qs) =>
      qs.map((x) => ({ ...x, correctOption: m === 'POLL' ? null : (x.correctOption ?? 1) })),
    );
  }

  function addQuestion() {
    setQuestions((qs) => [...qs, blank(mode)]);
    setSel(questions.length);
    setSaved(false);
  }

  function removeQuestion(i: number) {
    if (questions.length === 1) return;
    setQuestions((qs) => qs.filter((_, j) => j !== i));
    setSel((s) => Math.max(0, s >= i ? s - 1 : s));
    setSaved(false);
  }

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= questions.length) return;
    setQuestions((qs) => {
      const c = [...qs];
      [c[i], c[j]] = [c[j]!, c[i]!];
      return c;
    });
    setSel(j);
    setSaved(false);
  }

  function setOption(k: number, v: string) {
    patch({ options: q.options.map((o, i) => (i === k ? v : o)) });
  }
  function addOption() {
    if (q.options.length < 4) patch({ options: [...q.options, ''] });
  }
  function removeOption(k: number) {
    if (q.options.length <= 2) return;
    const options = q.options.filter((_, i) => i !== k);
    let c = q.correctOption;
    if (c !== null) c = c === k + 1 ? 1 : c > k + 1 ? c - 1 : c;
    patch({ options, correctOption: c });
  }

  async function save() {
    const parsed = CreateQuizSchema.safeParse({ title, mode, questions });
    if (!parsed.success) {
      setErrors(
        parsed.error.issues.map((i) => {
          const [a, n, f] = i.path;
          if (a === 'title') return 'חסרה כותרת';
          if (a === 'questions' && typeof n === 'number') {
            const where = `שאלה ${n + 1}`;
            if (f === 'text') return `${where}: חסר נוסח השאלה`;
            if (f === 'options') return `${where}: כל תשובה צריכה טקסט (2–4 תשובות)`;
            if (f === 'correctOption') return `${where}: יש לסמן תשובה נכונה`;
            return `${where}: ${i.message}`;
          }
          return i.message;
        }),
      );
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      if (initial) {
        await api(`/api/quizzes/${initial.id}`, { method: 'PUT', body: parsed.data });
        setSaved(true);
      } else {
        const r = await api<{ id: string }>('/api/quizzes', { method: 'POST', body: parsed.data });
        router.replace(`/quizzes/${r.id}`);
      }
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)]);
    } finally {
      setBusy(false);
    }
  }

  async function duplicate() {
    if (!initial) return;
    setBusy(true);
    try {
      const r = await api<{ id: string }>(`/api/quizzes/${initial.id}/duplicate`, {
        method: 'POST',
      });
      router.push(`/quizzes/${r.id}`);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)]);
      setBusy(false);
    }
  }

  async function remove() {
    if (!initial || !confirm('למחוק את החידון? לא ניתן לבטל.')) return;
    try {
      await api(`/api/quizzes/${initial.id}`, { method: 'DELETE' });
      router.push('/quizzes');
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)]);
    }
  }

  const input =
    'w-full rounded-2xl border-2 border-lilac-line bg-mist px-4 py-3 outline-none transition focus:border-violet focus:bg-white disabled:opacity-70';

  return (
    <div className="flex flex-col gap-6">
      {/* Header: title, mode, actions */}
      <div className="flex flex-wrap items-center gap-4">
        <Link href="/quizzes" className="text-ink-soft hover:text-violet">
          → החידונים שלי
        </Link>
        <input
          aria-label="כותרת"
          placeholder="שם החידון"
          value={title}
          disabled={locked}
          onChange={(e) => {
            setTitle(e.target.value);
            setSaved(false);
          }}
          className="font-display min-w-0 flex-1 rounded-full border-2 border-transparent bg-white px-6 py-3 text-2xl outline-none focus:border-violet disabled:bg-transparent"
        />
        <div
          className="flex rounded-full bg-white p-1.5 shadow-sm"
          role="radiogroup"
          aria-label="סוג"
        >
          {(['QUIZ', 'POLL'] as const).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={mode === m}
              disabled={locked}
              onClick={() => changeMode(m)}
              className={`rounded-full px-5 py-2 transition ${mode === m ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
            >
              {m === 'QUIZ' ? 'חידון' : 'סקר'}
            </button>
          ))}
        </div>
        {locked ? (
          <Button tone="sun" onClick={duplicate} disabled={busy}>
            שכפול לעריכה
          </Button>
        ) : (
          <Button tone="primary" onClick={save} disabled={busy}>
            {busy ? 'שומרים…' : 'שמירה'}
          </Button>
        )}
        {saved && <CheckBurst size={40} />}
      </div>

      {locked && (
        <p className="rounded-full bg-haze px-5 py-2.5 text-ink-soft">
          החידון הזה כבר הופעל, ולכן אינו ניתן לעריכה (כדי שהתוצאות הקודמות יישארו נכונות). שכפלו
          אותו כדי לשנות.
        </p>
      )}
      {errors.length > 0 && (
        <ErrorNote>
          {errors.map((e, i) => (
            <span key={i} className="block">
              {e}
            </span>
          ))}
        </ErrorNote>
      )}

      <div className="grid gap-6 lg:grid-cols-[240px_1fr_300px]">
        {/* Question list */}
        <Card className="flex flex-col gap-2 p-4">
          <h2 className="px-2 text-sm text-ink-soft">{questions.length} שאלות</h2>
          <ol className="flex flex-col gap-1.5">
            {questions.map((x, i) => (
              <li key={i}>
                <button
                  onClick={() => setSel(i)}
                  className={`flex w-full items-center gap-2 rounded-2xl px-3 py-2.5 text-right transition ${
                    i === sel ? 'bg-midnight text-white' : 'hover:bg-mist-2'
                  }`}
                >
                  <span
                    className={`font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm ${i === sel ? 'bg-sun text-midnight' : 'bg-haze'}`}
                  >
                    {i + 1}
                  </span>
                  <span className="truncate text-sm">{x.text || 'שאלה חדשה'}</span>
                </button>
              </li>
            ))}
          </ol>
          {!locked && questions.length < 100 && (
            <button
              onClick={addQuestion}
              className="mt-1 rounded-2xl border-2 border-dashed border-lilac-line px-3 py-2.5 text-violet hover:bg-mist-2"
            >
              + שאלה
            </button>
          )}
        </Card>

        {/* Edit panel */}
        <Card className="flex flex-col gap-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl">שאלה {sel + 1}</h2>
            {!locked && (
              <div className="flex gap-1">
                <IconBtn label="הזזה למעלה" onClick={() => move(sel, -1)} disabled={sel === 0}>
                  ↑
                </IconBtn>
                <IconBtn
                  label="הזזה למטה"
                  onClick={() => move(sel, 1)}
                  disabled={sel === questions.length - 1}
                >
                  ↓
                </IconBtn>
                <IconBtn
                  label="מחיקת שאלה"
                  onClick={() => removeQuestion(sel)}
                  disabled={questions.length === 1}
                >
                  ✕
                </IconBtn>
              </div>
            )}
          </div>
          <textarea
            aria-label="נוסח השאלה"
            placeholder="מה רוצים לשאול?"
            rows={3}
            maxLength={300}
            disabled={locked}
            value={q.text}
            onChange={(e) => patch({ text: e.target.value })}
            className={`${input} resize-none text-lg`}
          />
          <div className="flex flex-col gap-3">
            {q.options.map((o, k) => {
              const correct = mode === 'QUIZ' && q.correctOption === k + 1;
              return (
                <div key={k} className="flex items-center gap-3">
                  <KeyBadge n={k + 1} />
                  <input
                    aria-label={`תשובה ${k + 1}`}
                    placeholder={`תשובה ${k + 1}`}
                    maxLength={80}
                    disabled={locked}
                    value={o}
                    onChange={(e) => setOption(k, e.target.value)}
                    className={`${input} rounded-full`}
                    style={correct ? { borderColor: KEY_COLORS[2] } : undefined}
                  />
                  {mode === 'QUIZ' && (
                    <button
                      disabled={locked}
                      onClick={() => patch({ correctOption: k + 1 })}
                      aria-pressed={correct}
                      aria-label={`סימון תשובה ${k + 1} כנכונה`}
                      className={`shrink-0 rounded-full px-3 py-2 text-sm transition ${correct ? 'bg-mint text-midnight' : 'bg-mist-2 text-ink-soft hover:bg-haze'}`}
                    >
                      {correct ? '✓ נכונה' : 'נכונה?'}
                    </button>
                  )}
                  {!locked && q.options.length > 2 && (
                    <IconBtn label={`מחיקת תשובה ${k + 1}`} onClick={() => removeOption(k)}>
                      ✕
                    </IconBtn>
                  )}
                </div>
              );
            })}
            {!locked && q.options.length < 4 && (
              <button
                onClick={addOption}
                className="self-start rounded-full border-2 border-dashed border-lilac-line px-4 py-2 text-violet hover:bg-mist-2"
              >
                + תשובה
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-soft">זמן למענה:</span>
            {TIME_CHOICES.map((t) => (
              <button
                key={t}
                disabled={locked}
                onClick={() => patch({ timeLimitSec: t })}
                className={`rounded-full px-3.5 py-1.5 text-sm transition ${q.timeLimitSec === t ? 'bg-sun text-midnight' : 'bg-mist-2 text-ink-soft hover:bg-haze'}`}
              >
                {t} שנ׳
              </button>
            ))}
          </div>
        </Card>

        {/* What the caller hears */}
        <Card dark className="flex flex-col gap-4">
          <h2 className="font-display flex items-center gap-2 text-lg">
            <span aria-hidden="true">☎</span> מה המתקשר שומע
          </h2>
          <div className="flex flex-col gap-2 rounded-3xl bg-white/8 p-4 text-sm leading-relaxed text-lilac-soft">
            {callerPreview(sel + 1, q.text, q.options).map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 self-center" dir="ltr" aria-hidden="true">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, '*', 0, '#'].map((k) => {
              const n = typeof k === 'number' ? k : 0;
              const active = n >= 1 && n <= q.options.length;
              return (
                <span
                  key={String(k)}
                  className={`font-display flex h-11 w-11 items-center justify-center rounded-full text-lg ${active ? 'text-midnight' : 'bg-white/8 text-white/40'}`}
                  style={active ? { background: KEY_COLORS[n - 1] } : undefined}
                >
                  {k}
                </span>
              );
            })}
          </div>
          <p className="text-xs text-lilac-soft">
            {mode === 'QUIZ'
              ? 'תשובה נכונה ומהירה מקבלת יותר נקודות.'
              : 'בסקר אין תשובה נכונה: כל הצבעה נספרת.'}
          </p>
        </Card>
      </div>

      {initial && !locked && (
        <button onClick={remove} className="self-start text-sm text-danger hover:underline">
          מחיקת החידון
        </button>
      )}
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mist-2 text-ink-soft transition hover:bg-haze disabled:opacity-30"
    >
      {children}
    </button>
  );
}
