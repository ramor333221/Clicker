'use client';

import { ask } from '@/components/Dialog';
import {
  CreateQuizSchema,
  FINAL_MESSAGE_MAX,
  PART_TITLE_MAX,
  type PartTheme,
  type QuizMode,
} from '@klikerim/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { callerPreview } from '@/lib/caller-preview';
import { KEY_COLORS } from '@/lib/config';
import type { QuizDetail } from '@/lib/types';
import { useUnsavedGuard } from '@/lib/unsaved';
import { CheckBurst } from './CheckBurst';
import { KeyBadge } from './KeyBadge';
import { PART_LOOK, PART_THEMES, PartRow } from './Parts';
import { Button, Card, ErrorNote } from './ui';

interface Draft {
  /** The saved question's id; lets a played quiz have its parts changed without its questions. */
  id?: string;
  text: string;
  options: string[];
  correctOption: number | null;
  timeLimitSec: number;
  practice: boolean;
  /** Set when this question opens a new part of the quiz. */
  part: { title: string; theme: PartTheme } | null;
  /** A new question: its answers are put in a random order when the quiz is saved. */
  mix?: boolean;
}

/** What is saved, to tell whether anything changed since. */
function snapshot(title: string, mode: QuizMode, questions: Draft[], finalMessage: string): string {
  return JSON.stringify({
    title: title.trim(),
    mode,
    finalMessage: finalMessage.trim(),
    questions: questions.map(({ mix: _m, id: _id, ...x }) => x),
  });
}

/** Only the parts, by place: what a played quiz can still change. */
function partsSnapshot(questions: Draft[], finalMessage: string): string {
  return JSON.stringify([finalMessage.trim(), questions.map((x) => x.part)]);
}

/** The answers in a random order; the right one follows its text. */
function shuffled(d: Draft): Draft {
  const order = d.options.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return {
    ...d,
    options: order.map((i) => d.options[i]!),
    correctOption: d.correctOption === null ? null : order.indexOf(d.correctOption - 1) + 1,
    mix: false,
  };
}

const blank = (mode: QuizMode): Draft => ({
  text: '',
  options: ['', ''],
  correctOption: mode === 'QUIZ' ? 1 : null,
  timeLimitSec: 20,
  practice: false,
  part: null,
  mix: mode === 'QUIZ',
});

/** The next part's look: the first theme the quiz does not use yet. */
function nextTheme(questions: Draft[]): PartTheme {
  const used = new Set(questions.map((x) => x.part?.theme));
  return PART_THEMES.find((t) => !used.has(t)) ?? PART_THEMES[0];
}

const TIME_CHOICES = [10, 15, 20, 30, 45, 60];

const input =
  'w-full rounded-2xl border-2 border-lilac-line bg-mist px-4 py-3 outline-none transition focus:border-violet focus:bg-white disabled:opacity-70';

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
      id: q.id,
      text: q.text,
      options: q.options,
      correctOption: q.correctOption,
      timeLimitSec: q.timeLimitSec,
      practice: q.practice ?? false,
      part: q.part ? { title: q.part.title, theme: q.part.theme } : null,
    })) ?? [blank('QUIZ')],
  );
  const [finalMessage, setFinalMessage] = useState(initial?.finalMessage ?? '');
  const [sel, setSel] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  // The quiz as last saved (or loaded): leaving with changes asks first.
  const [savedSnap, setSavedSnap] = useState(() => snapshot(title, mode, questions, finalMessage));
  const [savedParts, setSavedParts] = useState(() => partsSnapshot(questions, finalMessage));
  // A played quiz keeps its questions, but its parts can still change.
  const dirty = locked
    ? partsSnapshot(questions, finalMessage) !== savedParts
    : snapshot(title, mode, questions, finalMessage) !== savedSnap;
  // The divider open for editing in the question list (the index of the question it opens).
  const [editPart, setEditPart] = useState<number | null>(null);
  useUnsavedGuard(dirty);
  // Ctrl+S saves.
  const saveRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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

  /** A new question at the end that opens a new part. */
  function addPart() {
    const n = questions.filter((x) => x.part).length + 1;
    setQuestions((qs) => [
      ...qs,
      { ...blank(mode), part: { title: `חלק ${n}`, theme: nextTheme(qs) } },
    ]);
    setSel(questions.length);
    setSaved(false);
  }

  /** Sets (or, with null, removes) the divider above question i; the question is not touched. */
  function setPartAt(i: number, part: Draft['part']) {
    setSaved(false);
    setQuestions((qs) => qs.map((x, j) => (j === i ? { ...x, part } : x)));
  }

  /** A new divider above question i. */
  function insertPart(i: number) {
    setPartAt(i, {
      title: `חלק ${questions.slice(0, i).filter((y) => y.part).length + 1}`,
      theme: nextTheme(questions),
    });
    setEditPart(i);
  }

  /** Moves the divider above question i by one question, if the place there is free. */
  function movePart(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= questions.length || questions[j]!.part) return;
    setSaved(false);
    setQuestions((qs) =>
      qs.map((x, k) =>
        k === j ? { ...x, part: qs[i]!.part } : k === i ? { ...x, part: null } : x,
      ),
    );
    setEditPart(j);
  }

  function removeQuestion(i: number) {
    if (questions.length === 1) return;
    // The divider above a deleted question stays: it moves to the question that takes its place.
    setQuestions((qs) => {
      const gone = qs[i]!;
      const rest = qs.filter((_, j) => j !== i);
      const heir = rest[i];
      if (gone.part && heir && !heir.part) rest[i] = { ...heir, part: gone.part };
      return rest;
    });
    setEditPart(null);
    setSel((s) => Math.max(0, s >= i ? s - 1 : s));
    setSaved(false);
  }

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= questions.length) return;
    // The questions swap places; the dividers stay where they are in the list.
    setQuestions((qs) => {
      const c = [...qs];
      c[i] = { ...qs[j]!, part: qs[i]!.part };
      c[j] = { ...qs[i]!, part: qs[j]!.part };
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
    // New quiz questions get their answers mixed now, so the right one is not always key 1.
    const ready = questions.map((x) =>
      x.mix && mode === 'QUIZ' && x.correctOption !== null ? shuffled(x) : { ...x, mix: false },
    );
    // Only the first question of a quiz can be the practice round (it may have been moved).
    const parsed = CreateQuizSchema.safeParse({
      title,
      mode,
      finalMessage,
      questions: ready.map(({ mix: _mix, id: _id, ...x }, i) => ({
        ...x,
        practice: x.practice && i === 0 && mode === 'QUIZ' && x.correctOption !== null,
      })),
    });
    if (!parsed.success) {
      setErrors(
        parsed.error.issues.map((i) => {
          const [a, n, f] = i.path;
          if (a === 'title') return 'חסרה כותרת';
          if (a === 'finalMessage') return `הודעת הסיום ארוכה מדי (עד ${FINAL_MESSAGE_MAX} תווים)`;
          if (a === 'questions' && n === undefined) {
            return 'בחידון צריכה להיות לפחות שאלה אחת שנכנסת לניקוד (לא סקר ולא ניסיון)';
          }
          if (a === 'questions' && typeof n === 'number') {
            const where = `שאלה ${n + 1}`;
            if (f === 'text') return `${where}: חסר נוסח השאלה`;
            if (f === 'options') return `${where}: כל תשובה צריכה טקסט (2–4 תשובות)`;
            if (f === 'correctOption') return `${where}: יש לסמן תשובה נכונה`;
            if (f === 'part') return `${where}: חסרה כותרת לחלק`;
            return `${where}: ${i.message}`;
          }
          return i.message;
        }),
      );
      return;
    }
    setErrors([]);
    setQuestions(ready);
    setBusy(true);
    try {
      if (initial) {
        await api(`/api/quizzes/${initial.id}`, { method: 'PUT', body: parsed.data });
        setSavedSnap(snapshot(title, mode, ready, finalMessage));
        setSavedParts(partsSnapshot(ready, finalMessage));
        setSaved(true);
      } else {
        const r = await api<{ id: string }>('/api/quizzes', { method: 'POST', body: parsed.data });
        setSavedSnap(snapshot(title, mode, ready, finalMessage));
        router.replace(`/quizzes/${r.id}`);
      }
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)]);
    } finally {
      setBusy(false);
    }
  }

  /** A played quiz: saves only the dividers; its questions and results stay as they are. */
  async function saveParts() {
    if (!initial) return;
    const empty = questions.findIndex((x) => x.part && !x.part.title.trim());
    if (empty >= 0) {
      setErrors([`שאלה ${empty + 1}: חסרה כותרת לחלק`]);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await api(`/api/quizzes/${initial.id}/parts`, {
        method: 'PUT',
        body: {
          finalMessage,
          parts: questions.flatMap((x) =>
            x.part && x.id
              ? [{ questionId: x.id, title: x.part.title.trim(), theme: x.part.theme }]
              : [],
          ),
        },
      });
      setSavedParts(partsSnapshot(questions, finalMessage));
      setSaved(true);
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)]);
    } finally {
      setBusy(false);
    }
  }

  saveRef.current = () => {
    if (busy) return;
    if (locked) {
      if (dirty) void saveParts();
    } else void save();
  };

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
    if (!initial) return;
    const ok = await ask({
      title: 'למחוק את החידון?',
      message: 'לא ניתן לבטל.',
      confirmText: 'מחיקה',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/quizzes/${initial.id}`, { method: 'DELETE' });
      router.push('/quizzes');
    } catch (e) {
      setErrors([e instanceof Error ? e.message : String(e)]);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header: title, mode, actions */}
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="sr-only">{initial ? `עריכת חידון: ${title}` : 'חידון חדש'}</h1>
        <Link
          href="/quizzes"
          className="inline-flex min-h-11 items-center text-ink-soft hover:text-violet"
        >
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
          className="font-display min-w-0 flex-1 basis-64 rounded-full border-2 border-transparent bg-white px-6 py-3 text-2xl outline-none focus:border-violet disabled:bg-transparent"
        />
        <div className="flex rounded-full bg-white p-1.5 shadow-sm" role="group" aria-label="סוג">
          {(['QUIZ', 'POLL'] as const).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              disabled={locked}
              onClick={() => changeMode(m)}
              className={`min-h-11 rounded-full px-5 py-2 transition ${mode === m ? 'bg-midnight text-white' : 'text-ink-soft hover:bg-mist-2'}`}
            >
              {m === 'QUIZ' ? 'חידון' : 'סקר'}
            </button>
          ))}
        </div>
        {locked && dirty && (
          <Button tone="primary" onClick={saveParts} disabled={busy}>
            {busy ? 'שומרים…' : 'שמירת החלקים והודעת הסיום'}
          </Button>
        )}
        {locked ? (
          <Button tone="sun" onClick={duplicate} disabled={busy}>
            שכפול לעריכה
          </Button>
        ) : (
          <Button tone="primary" onClick={save} disabled={busy}>
            {busy ? 'שומרים…' : 'שמירה'}
          </Button>
        )}
        <span role="status" className="relative empty:hidden">
          {saved && !dirty && (
            <>
              <CheckBurst size={40} />
              <span className="sr-only">נשמר</span>
            </>
          )}
        </span>
        {dirty && (
          <span
            role="status"
            className="flex items-center gap-2 rounded-full bg-sun/30 px-4 py-2 text-sm text-ink"
          >
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-sun" aria-hidden="true" />
            יש שינויים שלא נשמרו
          </span>
        )}
      </div>

      {locked && (
        <p className="rounded-full bg-haze px-5 py-2.5 text-ink-soft">
          החידון הזה כבר הופעל, ולכן השאלות אינן ניתנות לעריכה (כדי שהתוצאות הקודמות יישארו נכונות).
          שכפלו אותו כדי לשנות שאלות. את החלוקה לחלקים ואת הודעת הסיום אפשר לשנות גם עכשיו.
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_minmax(0,1fr)_300px]">
        {/* Question list */}
        <Card className="flex flex-col gap-2 p-4">
          <h2 className="px-2 text-sm text-ink-soft">{questions.length} שאלות</h2>
          <ol className="flex flex-col gap-1.5">
            {questions.map((x, i) => (
              <li key={i}>
                {x.part ? (
                  <PartListItem
                    part={x.part}
                    number={questions.slice(0, i + 1).filter((y) => y.part).length}
                    open={editPart === i}
                    onToggle={() => setEditPart(editPart === i ? null : i)}
                    onChange={(p) => setPartAt(i, p)}
                    onRemove={() => {
                      setPartAt(i, null);
                      setEditPart(null);
                    }}
                    onUp={i > 0 && !questions[i - 1]!.part ? () => movePart(i, -1) : undefined}
                    onDown={
                      i < questions.length - 1 && !questions[i + 1]!.part
                        ? () => movePart(i, 1)
                        : undefined
                    }
                  />
                ) : (
                  <button
                    onClick={() => insertPart(i)}
                    aria-label={`הוספת חלוקה לפני שאלה ${i + 1}`}
                    className="group flex w-full items-center gap-2 px-2 py-0.5 text-xs text-violet opacity-0 transition hover:opacity-100 focus-visible:opacity-100"
                  >
                    <span className="h-px flex-1 border-t-2 border-dashed border-lilac-line" />
                    ✦ חלוקה כאן
                    <span className="h-px flex-1 border-t-2 border-dashed border-lilac-line" />
                  </button>
                )}
                <button
                  onClick={() => setSel(i)}
                  aria-current={i === sel ? 'true' : undefined}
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
                  {mode === 'QUIZ' && i === 0 && x.practice && x.correctOption !== null && (
                    <span
                      className={`ms-auto shrink-0 rounded-full px-2 py-0.5 text-xs ${i === sel ? 'bg-sun text-midnight' : 'bg-sun/40 text-ink'}`}
                    >
                      ניסיון
                    </span>
                  )}
                  {mode === 'QUIZ' && x.correctOption === null && (
                    <span
                      className={`ms-auto shrink-0 rounded-full px-2 py-0.5 text-xs ${i === sel ? 'bg-mint text-midnight' : 'bg-mint/40 text-ink'}`}
                    >
                      סקר
                    </span>
                  )}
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
          {!locked && questions.length < 100 && (
            <button
              onClick={addPart}
              className="rounded-2xl border-2 border-dashed border-lilac-line px-3 py-2.5 text-violet hover:bg-mist-2"
            >
              + חלק חדש
            </button>
          )}
        </Card>

        {/* Edit panel */}
        <Card className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl">שאלה {sel + 1}</h2>
            {!locked && (
              <div className="flex gap-1">
                <IconBtn
                  label={`הזזת שאלה ${sel + 1} למעלה`}
                  onClick={() => move(sel, -1)}
                  disabled={sel === 0}
                >
                  ↑
                </IconBtn>
                <IconBtn
                  label={`הזזת שאלה ${sel + 1} למטה`}
                  onClick={() => move(sel, 1)}
                  disabled={sel === questions.length - 1}
                >
                  ↓
                </IconBtn>
                <IconBtn
                  label={`מחיקת שאלה ${sel + 1}`}
                  onClick={() => removeQuestion(sel)}
                  disabled={questions.length === 1}
                >
                  ✕
                </IconBtn>
              </div>
            )}
          </div>
          <PartEditor
            part={q.part}
            locked={false}
            onChange={(part) => patch({ part })}
            fresh={() => ({
              title: `חלק ${questions.slice(0, sel + 1).filter((y) => y.part).length + 1}`,
              theme: nextTheme(questions),
            })}
          />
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
          {mode === 'QUIZ' && q.correctOption !== null ? (
            <RightAndWrong
              draft={q}
              locked={locked}
              onChange={patch}
              onMix={() => patch(shuffled(q))}
            />
          ) : (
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
                    {mode === 'QUIZ' && q.correctOption !== null && (
                      <button
                        disabled={locked}
                        onClick={() => patch({ correctOption: k + 1 })}
                        aria-pressed={correct}
                        aria-label={`סימון תשובה ${k + 1} כנכונה`}
                        className={`min-h-11 shrink-0 rounded-full px-3 py-2 text-sm transition ${correct ? 'bg-mint text-midnight' : 'bg-mist-2 text-ink-soft hover:bg-haze'}`}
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
                  className="self-start rounded-full border-2 border-dashed border-lilac-line px-4 py-2.5 text-violet hover:bg-mist-2"
                >
                  + תשובה
                </button>
              )}
            </div>
          )}
          {mode === 'QUIZ' && sel === 0 && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start rounded-3xl bg-sun/25 py-2 ps-2 pe-4 text-sm">
              <input
                type="checkbox"
                disabled={locked}
                checked={q.practice && q.correctOption !== null}
                onChange={(e) =>
                  patch({
                    practice: e.target.checked,
                    ...(e.target.checked && q.correctOption === null ? { correctOption: 1 } : {}),
                  })
                }
                className="h-5 w-5 shrink-0 accent-[#FFC93C]"
              />
              <span>
                שאלת ניסיון
                <span className="text-ink-soft"> · המתקשרים שומעים אם צדקו, בלי נקודות</span>
              </span>
            </label>
          )}
          {mode === 'QUIZ' && (
            <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start rounded-3xl bg-mist-2 py-2 ps-2 pe-4 text-sm">
              <input
                type="checkbox"
                disabled={locked}
                checked={q.correctOption === null}
                onChange={(e) =>
                  patch(
                    e.target.checked
                      ? { correctOption: null, practice: false }
                      : { correctOption: 1 },
                  )
                }
                className="h-5 w-5 shrink-0 accent-[#3CCB9A]"
              />
              <span>
                שאלת סקר בתוך החידון
                <span className="text-ink-soft"> · אין תשובה נכונה, הניקוד לא משתנה</span>
              </span>
            </label>
          )}
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="זמן למענה">
            <span className="text-sm text-ink-soft">זמן למענה:</span>
            {TIME_CHOICES.map((t) => (
              <button
                key={t}
                disabled={locked}
                aria-pressed={q.timeLimitSec === t}
                onClick={() => patch({ timeLimitSec: t })}
                className={`min-h-11 rounded-full px-3.5 py-1.5 text-sm transition ${q.timeLimitSec === t ? 'bg-sun text-midnight' : 'bg-mist-2 text-ink-soft hover:bg-haze'}`}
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
            {callerPreview(q.options.length, sel === 0 && q.practice && mode === 'QUIZ').map(
              (line, i) => (
                <p key={i}>{line}</p>
              ),
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 self-center" dir="ltr" aria-hidden="true">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, '*', 0, '#'].map((k) => {
              const n = typeof k === 'number' ? k : 0;
              const active = n >= 1 && n <= q.options.length;
              return (
                <span
                  key={String(k)}
                  className={`font-display flex h-11 w-11 items-center justify-center rounded-full text-lg ${active ? 'text-midnight' : 'bg-white/8 text-white/60'}`}
                  style={active ? { background: KEY_COLORS[n - 1] } : undefined}
                >
                  {k}
                </span>
              );
            })}
          </div>
          <p className="text-xs text-lilac-soft">
            {mode === 'QUIZ' && sel === 0 && q.practice && q.correctOption !== null
              ? 'שאלת ניסיון: המתקשר שומע אם צדק, והניקוד מתחיל מהשאלה הבאה.'
              : mode === 'QUIZ' && q.correctOption === null
                ? 'שאלת סקר: המתקשר שומע "הצבעתכם התקבלה", והניקוד לא משתנה.'
                : mode === 'QUIZ'
                  ? 'תשובה נכונה ומהירה מקבלת יותר נקודות.'
                  : 'בסקר אין תשובה נכונה: כל הצבעה נספרת.'}
          </p>
        </Card>
      </div>

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-2 text-xl">
            <span aria-hidden="true">🏁</span> הודעת סיום
          </h2>
          <span className="text-sm text-ink-soft">
            מוצגת במסך ההקרנה בסוף המשחק, מתחת למנצחים · אפשר לשנות גם אחרי שהחידון הופעל
          </span>
        </div>
        <textarea
          aria-label="הודעת סיום"
          placeholder="למשל: תודה לכולם! נתראה בחידון הבא"
          rows={3}
          maxLength={FINAL_MESSAGE_MAX}
          value={finalMessage}
          onChange={(e) => {
            setFinalMessage(e.target.value);
            setSaved(false);
          }}
          className={`${input} resize-none text-lg`}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-ink-soft">
            {finalMessage.length}/{FINAL_MESSAGE_MAX} · ריק = בלי הודעה
          </span>
          {finalMessage.trim() && (
            <span
              className="max-w-[70%] truncate rounded-2xl bg-midnight px-4 py-2 text-sm text-white"
              dir="auto"
              title="תצוגה מקדימה"
            >
              {finalMessage}
            </span>
          )}
        </div>
      </Card>

      {initial && !locked && (
        <button
          onClick={remove}
          className="min-h-11 self-start text-sm text-danger hover:underline"
        >
          מחיקת החידון
        </button>
      )}
    </div>
  );
}

/**
 * A quiz question: the right answer and up to 3 wrong ones, each in its own place. The keys the
 * callers press are mixed by the system (when saving, or with 🔀); the order is shown below.
 */
function RightAndWrong({
  draft: q,
  locked,
  onChange,
  onMix,
}: {
  draft: Draft;
  locked: boolean;
  onChange: (p: Partial<Draft>) => void;
  onMix: () => void;
}) {
  const right = (q.correctOption ?? 1) - 1;
  const wrong = q.options.map((_, i) => i).filter((i) => i !== right);
  const set = (k: number, v: string) =>
    onChange({ options: q.options.map((o, i) => (i === k ? v : o)) });
  function addWrong() {
    if (q.options.length >= 4) return;
    // The new field shows last; the keys are mixed again on saving (or with 🔀).
    onChange({ options: [...q.options, ''], mix: true });
  }
  function removeWrong(k: number) {
    if (q.options.length <= 2) return;
    onChange({
      options: q.options.filter((_, i) => i !== k),
      correctOption: right + 1 - (k < right ? 1 : 0),
    });
  }
  const field = `${input} rounded-full`;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <span className="text-sm text-ink-soft">✓ התשובה הנכונה</span>
        <input
          aria-label="התשובה הנכונה"
          placeholder="התשובה הנכונה"
          maxLength={80}
          disabled={locked}
          value={q.options[right] ?? ''}
          onChange={(e) => set(right, e.target.value)}
          className={`${field} !bg-mint/10`}
          style={{ borderColor: KEY_COLORS[2] }}
        />
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-ink-soft">✕ תשובות שגויות (1 עד 3)</span>
        {wrong.map((k, j) => (
          <div key={k} className="flex items-center gap-2">
            <input
              aria-label={`תשובה שגויה ${j + 1}`}
              placeholder={`תשובה שגויה ${j + 1}`}
              maxLength={80}
              disabled={locked}
              value={q.options[k] ?? ''}
              onChange={(e) => set(k, e.target.value)}
              className={field}
            />
            {!locked && wrong.length > 1 && (
              <IconBtn label={`מחיקת תשובה שגויה ${j + 1}`} onClick={() => removeWrong(k)}>
                ✕
              </IconBtn>
            )}
          </div>
        ))}
        {!locked && wrong.length < 3 && (
          <button
            onClick={addWrong}
            className="self-start rounded-full border-2 border-dashed border-lilac-line px-4 py-2.5 text-violet hover:bg-mist-2"
          >
            + תשובה שגויה
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2 rounded-3xl bg-mist p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-ink-soft">
            {q.mix ? 'הסדר יעורבב אוטומטית בשמירה' : 'סדר המקשים אצל המתקשרים'}
          </span>
          {!locked && (
            <button
              type="button"
              onClick={onMix}
              className="min-h-11 rounded-full bg-white px-3 py-1 text-sm text-violet hover:bg-mist-2"
            >
              🔀 ערבוב
            </button>
          )}
        </div>
        {!q.mix && (
          <ol className="flex flex-col gap-1.5">
            {q.options.map((o, k) => (
              <li key={k} className="flex items-center gap-2 text-sm">
                <KeyBadge n={k + 1} />
                <span className={`truncate ${k === right ? 'font-bold' : ''}`} dir="auto">
                  {o || '…'}
                </span>
                {k === right && (
                  <span className="rounded-full bg-mint px-2 py-0.5 text-xs text-midnight">
                    ✓ נכונה
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/**
 * Whether this question opens a new part, and the part's title and look. The divider shows on the
 * projector when the question opens, and the part's badge stays on every question in it.
 */
function PartEditor({
  part,
  locked,
  onChange,
  fresh,
}: {
  part: Draft['part'];
  locked: boolean;
  onChange: (p: Draft['part']) => void;
  fresh: () => NonNullable<Draft['part']>;
}) {
  if (!part) {
    if (locked) return null;
    return (
      <button
        onClick={() => onChange(fresh())}
        className="flex items-center gap-2 self-start rounded-full border-2 border-dashed border-lilac-line px-4 py-2.5 text-sm text-violet hover:bg-mist-2"
      >
        <span aria-hidden="true">✦</span> פתיחת חלק חדש מהשאלה הזו
      </button>
    );
  }
  const look = PART_LOOK[part.theme];
  return (
    <div
      className="flex flex-col gap-3 rounded-3xl p-4"
      style={{ background: `${look.color}22`, boxShadow: `inset 0 0 0 2px ${look.color}` }}
    >
      <div className="flex items-center gap-3">
        <span
          className="font-display flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xl"
          style={{ background: look.color, color: look.ink, boxShadow: `0 4px 0 ${look.deep}` }}
          aria-hidden="true"
        >
          {look.emblem}
        </span>
        <textarea
          aria-label="כותרת החלק"
          placeholder="כותרת החלק, למשל: סבב פתיחה – שאלות על חגי תשרי"
          rows={2}
          maxLength={PART_TITLE_MAX}
          disabled={locked}
          value={part.title}
          onChange={(e) => onChange({ ...part, title: e.target.value })}
          className={`${input} resize-none !bg-white font-bold`}
        />
        {!locked && (
          <IconBtn label="ביטול החלק" onClick={() => onChange(null)}>
            ✕
          </IconBtn>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="עיצוב החלק">
        <span className="text-sm text-ink-soft">עיצוב:</span>
        {PART_THEMES.map((t) => {
          const l = PART_LOOK[t];
          const on = part.theme === t;
          return (
            <button
              key={t}
              aria-pressed={on}
              aria-label={l.name}
              title={l.name}
              disabled={locked}
              onClick={() => onChange({ ...part, theme: t })}
              className={`flex h-11 w-11 items-center justify-center rounded-xl text-base transition ${on ? 'scale-110 ring-2 ring-midnight ring-offset-2' : 'hover:scale-105'}`}
              style={{ background: l.color, color: l.ink, boxShadow: `0 3px 0 ${l.deep}` }}
            >
              {l.emblem}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-ink-soft">
        כשהשאלה נפתחת, המסך מציג את מעבר החלק בעיצוב הזה; כל שאלות החלק מסומנות בתג שלו.
      </p>
    </div>
  );
}

/**
 * A divider in the question list. Click it to rename it, change its look, move it one question up
 * or down, or delete it. None of this changes a question.
 */
function PartListItem({
  part,
  number,
  open,
  onToggle,
  onChange,
  onRemove,
  onUp,
  onDown,
}: {
  part: NonNullable<Draft['part']>;
  number: number;
  open: boolean;
  onToggle: () => void;
  onChange: (p: NonNullable<Draft['part']>) => void;
  onRemove: () => void;
  onUp?: () => void;
  onDown?: () => void;
}) {
  const look = PART_LOOK[part.theme];
  return (
    <div className="flex flex-col">
      <button
        onClick={onToggle}
        aria-expanded={open}
        title="עריכת החלק"
        className="min-h-11 w-full rounded-xl text-right transition hover:bg-mist-2"
      >
        <PartRow title={part.title || 'חלק ללא שם'} theme={part.theme} number={number} />
      </button>
      {open && (
        <div
          className="mt-1 mb-1 flex flex-col gap-2 rounded-2xl p-2.5"
          style={{ background: `${look.color}22`, boxShadow: `inset 0 0 0 2px ${look.color}` }}
        >
          <textarea
            aria-label="כותרת החלק"
            placeholder="כותרת החלק"
            rows={3}
            maxLength={PART_TITLE_MAX}
            autoFocus
            value={part.title}
            onChange={(e) => onChange({ ...part, title: e.target.value })}
            className="w-full resize-none rounded-2xl border-2 border-lilac-line bg-white px-3 py-1.5 text-sm font-bold outline-none focus:border-violet"
          />
          <span className="-mt-1 text-end text-xs text-ink-soft">
            {part.title.length}/{PART_TITLE_MAX}
          </span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="עיצוב החלק">
            {PART_THEMES.map((t) => {
              const l = PART_LOOK[t];
              const on = part.theme === t;
              return (
                <button
                  key={t}
                  aria-pressed={on}
                  aria-label={l.name}
                  title={l.name}
                  onClick={() => onChange({ ...part, theme: t })}
                  className={`flex h-11 w-11 items-center justify-center rounded-lg text-xs transition ${on ? 'ring-2 ring-midnight ring-offset-1' : 'hover:scale-105'}`}
                  style={{ background: l.color, color: l.ink, boxShadow: `0 2px 0 ${l.deep}` }}
                >
                  {l.emblem}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1">
            <IconBtn label="הזזת החלוקה שאלה אחת למעלה" onClick={() => onUp?.()} disabled={!onUp}>
              ↑
            </IconBtn>
            <IconBtn
              label="הזזת החלוקה שאלה אחת למטה"
              onClick={() => onDown?.()}
              disabled={!onDown}
            >
              ↓
            </IconBtn>
            <span className="flex-1" />
            <button
              onClick={onRemove}
              className="min-h-11 rounded-full px-3 py-1.5 text-sm text-danger hover:bg-white"
            >
              מחיקת החלוקה
            </button>
          </div>
          <p className="text-xs text-ink-soft">השאלות עצמן לא משתנות.</p>
        </div>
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
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mist-2 text-ink-soft transition hover:bg-haze disabled:opacity-30"
    >
      {children}
    </button>
  );
}
