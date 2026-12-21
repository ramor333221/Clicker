'use client';

import { ask } from '@/components/Dialog';
import {
  CreateQuizSchema,
  FINAL_MESSAGE_MAX,
  PART_TITLE_MAX,
  type PartTheme,
} from '@klikerim/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { callerPreview } from '@/lib/caller-preview';
import { KEY_COLORS } from '@/lib/config';
import type { QuizDetail } from '@/lib/types';
import { useUnsavedGuard } from '@/lib/unsaved';
import { CheckBurst } from './CheckBurst';
import { KeyBadge } from './KeyBadge';
import { PART_LOOK, PART_THEMES } from './Parts';
import { SideMenu } from './SideMenu';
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
  /** The right answer from before the question became a poll, for changing it back. */
  wasRight?: number;
}

/** What the middle of the window edits: a question, the part it opens, or the final message. */
type View = 'question' | 'part' | 'end';

/** Each question is a quiz or a poll question; with only poll questions, the whole game is a poll. */
const modeOf = (questions: Draft[]) =>
  questions.every((x) => x.correctOption === null) ? ('POLL' as const) : ('QUIZ' as const);

/** A question as it is sent and compared: without what only this window needs. */
const plain = ({ mix: _m, id: _id, wasRight: _w, ...x }: Draft) => x;

/** What is saved, to tell whether anything changed since. */
function snapshot(title: string, questions: Draft[], finalMessage: string): string {
  return JSON.stringify({
    title: title.trim(),
    finalMessage: finalMessage.trim(),
    questions: questions.map(plain),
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

const blank = (poll = false): Draft => ({
  text: '',
  options: ['', ''],
  correctOption: poll ? null : 1,
  timeLimitSec: 20,
  practice: false,
  part: null,
  mix: !poll,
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
 * Fills one screen on wide screens: the question list, the question (or part, or final message)
 * being edited, and what a caller hears and presses.
 * A quiz that has been played is shown read-only, with a "duplicate" button instead of save.
 */
export function QuizEditor({ initial }: { initial?: QuizDetail }) {
  const router = useRouter();
  const locked = initial?.locked ?? false;
  const [title, setTitle] = useState(initial?.title ?? '');
  const [questions, setQuestions] = useState<Draft[]>(
    initial?.questions.map((q) => ({
      id: q.id,
      text: q.text,
      options: q.options,
      correctOption: q.correctOption,
      timeLimitSec: q.timeLimitSec,
      practice: q.practice ?? false,
      part: q.part ? { title: q.part.title, theme: q.part.theme } : null,
    })) ?? [blank()],
  );
  const [finalMessage, setFinalMessage] = useState(initial?.finalMessage ?? '');
  const [sel, setSel] = useState(0);
  const [view, setView] = useState<View>('question');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  // The quiz as last saved (or loaded): leaving with changes asks first.
  const [savedSnap, setSavedSnap] = useState(() => snapshot(title, questions, finalMessage));
  const [savedParts, setSavedParts] = useState(() => partsSnapshot(questions, finalMessage));
  // A played quiz keeps its questions, but its parts can still change.
  const dirty = locked
    ? partsSnapshot(questions, finalMessage) !== savedParts
    : snapshot(title, questions, finalMessage) !== savedSnap;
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
  const poll = q.correctOption === null;
  const practice = sel === 0 && q.practice && !poll;
  /** The number of the part question i belongs to, or 0. */
  const partNumber = (i: number) => questions.slice(0, i + 1).filter((x) => x.part).length;

  function show(i: number, v: View = 'question') {
    setSel(i);
    setView(v);
  }

  function patch(p: Partial<Draft>) {
    setSaved(false);
    setQuestions((qs) => qs.map((x, i) => (i === sel ? { ...x, ...p } : x)));
  }

  /** Makes the open question a quiz question (one right answer) or a poll question. */
  function setPoll(on: boolean) {
    if (on === poll) return;
    patch(
      on
        ? { correctOption: null, practice: false, wasRight: q.correctOption ?? undefined }
        : { correctOption: Math.min(q.wasRight ?? 1, q.options.length), mix: true },
    );
  }

  /** A new question at the end, of the same kind as the open one. */
  function addQuestion() {
    setQuestions((qs) => [...qs, blank(poll)]);
    show(questions.length);
    setSaved(false);
  }

  /** A new part at the end, with its first question. */
  function addPart() {
    const title = `חלק ${partNumber(questions.length) + 1}`;
    setQuestions((qs) => [...qs, { ...blank(poll), part: { title, theme: nextTheme(qs) } }]);
    show(questions.length, 'part');
    setSaved(false);
  }

  /** Sets (or, with null, removes) the divider above question i; the question is not touched. */
  function setPartAt(i: number, part: Draft['part']) {
    setSaved(false);
    setQuestions((qs) => qs.map((x, j) => (j === i ? { ...x, part } : x)));
  }

  /** Question i opens a new part. */
  function insertPart(i: number) {
    setPartAt(i, {
      title: `חלק ${partNumber(i) + 1}`,
      theme: nextTheme(questions),
    });
    show(i, 'part');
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
    setSel(j);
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
    patch({ options, correctOption: c, wasRight: undefined });
  }

  async function save() {
    // New quiz questions get their answers mixed now, so the right one is not always key 1.
    const ready = questions.map((x) =>
      x.mix && x.correctOption !== null ? shuffled(x) : { ...x, mix: false },
    );
    // Only the first question of a quiz can be the practice round (it may have been moved).
    const parsed = CreateQuizSchema.safeParse({
      title,
      mode: modeOf(ready),
      finalMessage,
      questions: ready.map((x, i) => ({
        ...plain(x),
        practice: x.practice && i === 0 && x.correctOption !== null,
      })),
    });
    if (!parsed.success) {
      // Opens the first thing to fix.
      const [, at, what] =
        parsed.error.issues.find((i) => typeof i.path[1] === 'number')?.path ?? [];
      if (typeof at === 'number') show(at, what === 'part' ? 'part' : 'question');
      setErrors(
        parsed.error.issues.map((i) => {
          const [a, n, f] = i.path;
          if (a === 'title') return 'חסר שם לחידון';
          if (a === 'finalMessage') return `הודעת הסיום ארוכה מדי (עד ${FINAL_MESSAGE_MAX} תווים)`;
          if (a === 'questions' && n === undefined) {
            return 'שאלת ניסיון לא נותנת נקודות. הוסיפו עוד שאלת חידון, או בטלו את הניסיון';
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
        setSavedSnap(snapshot(title, ready, finalMessage));
        setSavedParts(partsSnapshot(ready, finalMessage));
        setSaved(true);
      } else {
        const r = await api<{ id: string }>('/api/quizzes', { method: 'POST', body: parsed.data });
        setSavedSnap(snapshot(title, ready, finalMessage));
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
      show(empty, 'part');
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
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <h1 className="sr-only">{initial ? `עריכת חידון: ${title}` : 'חידון חדש'}</h1>
      <div className="flex flex-wrap items-center gap-3">
        <SideMenu />
        <input
          aria-label="כותרת"
          placeholder="כתבו כאן את שם החידון"
          value={title}
          disabled={locked}
          onChange={(e) => {
            setTitle(e.target.value);
            setSaved(false);
          }}
          className="font-display min-h-11 min-w-0 flex-1 basis-56 rounded-full border-2 border-lilac-line bg-white px-5 py-1.5 text-xl outline-none focus:border-violet disabled:border-transparent disabled:bg-transparent"
        />
        {dirty && (
          <span
            role="status"
            className="flex items-center gap-2 rounded-full bg-sun/30 px-4 py-2 text-sm text-ink"
          >
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-sun" aria-hidden="true" />
            יש שינויים שלא נשמרו
          </span>
        )}
        <span role="status" className="relative empty:hidden">
          {saved && !dirty && (
            <>
              <CheckBurst size={40} />
              <span className="sr-only">נשמר</span>
            </>
          )}
        </span>
        {locked && dirty && (
          <Button tone="primary" onClick={saveParts} disabled={busy}>
            {busy ? 'שומרים…' : 'שמירת החלקים והודעת הסיום'}
          </Button>
        )}
        {locked ? (
          <Button tone="sun" onClick={duplicate} disabled={busy}>
            יצירת עותק לעריכה
          </Button>
        ) : (
          <Button tone="primary" onClick={save} disabled={busy}>
            {busy ? 'שומרים…' : 'שמירת החידון'}
          </Button>
        )}
        {initial && !locked && (
          <Button tone="danger" onClick={remove}>
            מחיקת החידון
          </Button>
        )}
      </div>

      {locked && (
        <p className="rounded-3xl bg-haze px-5 py-2 text-sm text-ink-soft">
          החידון כבר הופעל, ולכן אי אפשר לשנות את השאלות. לשינוי שאלות, צרו עותק. את החלקים ואת
          הודעת הסיום אפשר לשנות גם עכשיו.
        </p>
      )}
      {errors.length > 0 && (
        <div className="shrink-0 overflow-y-auto lg:max-h-24">
          <ErrorNote>
            {errors.map((e, i) => (
              <span key={i} className="block">
                {e}
              </span>
            ))}
          </ErrorNote>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[270px_minmax(0,1fr)_270px] lg:grid-rows-[minmax(0,1fr)]">
        {/* The list: parts, questions, final message */}
        <Card className="flex min-h-0 flex-col gap-2 !p-3">
          <h2 className="px-2 text-sm text-ink-soft">
            {questions.length === 1 ? 'שאלה אחת' : `${questions.length} שאלות`} · לחצו על שורה
            לעריכה
          </h2>
          <ol className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-1">
            {questions.map((x, i) => {
              const color = partColor(questions, i);
              const on = view === 'question' && i === sel;
              return (
                <li key={i} className="shrink-0">
                  {x.part && (
                    <PartHeader
                      part={x.part}
                      number={partNumber(i)}
                      on={view === 'part' && i === sel}
                      onClick={() => show(i, 'part')}
                    />
                  )}
                  <button
                    onClick={() => show(i)}
                    aria-current={on ? 'true' : undefined}
                    className={`flex min-h-11 w-full items-center gap-2 px-2.5 py-1.5 text-right transition ${color ? 'rounded-e-2xl border-s-4' : 'rounded-2xl'} ${on ? 'bg-midnight text-white' : 'hover:bg-mist-2'}`}
                    style={color ? { borderColor: color } : undefined}
                  >
                    <span
                      className={`font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm ${on ? 'bg-sun text-midnight' : 'bg-haze'}`}
                    >
                      {i + 1}
                    </span>
                    <span className="truncate text-sm">{x.text || 'שאלה חדשה'}</span>
                    {i === 0 && x.practice && x.correctOption !== null && (
                      <span className="ms-auto shrink-0 rounded-full bg-sun px-2 py-0.5 text-xs text-midnight">
                        ניסיון
                      </span>
                    )}
                    {x.correctOption === null && (
                      <span className="ms-auto shrink-0 rounded-full bg-mint px-2 py-0.5 text-xs text-midnight">
                        סקר
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
          {!locked && questions.length < 100 && (
            <>
              <Button onClick={addQuestion}>+ הוספת שאלה</Button>
              <button
                onClick={addPart}
                className="mt-1 min-h-11 rounded-2xl border-2 border-dashed border-violet px-3 py-1 text-violet hover:bg-mist-2"
              >
                + הוספת חלק
                <span className="block text-xs text-ink-soft">קבוצת שאלות עם כותרת משלה</span>
              </button>
            </>
          )}
          <button
            onClick={() => setView('end')}
            aria-current={view === 'end' ? 'true' : undefined}
            className={`flex min-h-11 items-center gap-2 rounded-2xl px-3 py-1.5 text-right transition ${view === 'end' ? 'bg-midnight text-white' : 'bg-mist-2 hover:bg-haze'}`}
          >
            <span aria-hidden="true">🏁</span> הודעת סיום
            <span
              className={`ms-auto text-xs ${view === 'end' ? 'text-lilac-soft' : 'text-ink-soft'}`}
            >
              {finalMessage.trim() ? '✓ יש' : 'אין'}
            </span>
          </button>
        </Card>

        {/* What is being edited */}
        <Card className="flex min-h-0 flex-col gap-3 overflow-y-auto !p-4">
          {view === 'end' && (
            <FinalMessage
              value={finalMessage}
              onChange={(v) => {
                setFinalMessage(v);
                setSaved(false);
              }}
            />
          )}
          {view === 'part' && q.part && (
            <PartPanel
              part={q.part}
              number={partNumber(sel)}
              first={sel + 1}
              onChange={(p) => setPartAt(sel, p)}
              onRemove={() => {
                setPartAt(sel, null);
                setView('question');
              }}
              onUp={sel > 0 && !questions[sel - 1]!.part ? () => movePart(sel, -1) : undefined}
              onDown={
                sel < questions.length - 1 && !questions[sel + 1]!.part
                  ? () => movePart(sel, 1)
                  : undefined
              }
              onDone={() => setView('question')}
            />
          )}
          {(view === 'question' || (view === 'part' && !q.part)) && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display me-auto text-xl">
                  שאלה {sel + 1} מתוך {questions.length}
                </h2>
                {!q.part && (
                  <SmallBtn onClick={() => insertPart(sel)}>✦ להתחיל כאן חלק חדש</SmallBtn>
                )}
                {!locked && questions.length > 1 && (
                  <>
                    <SmallBtn onClick={() => move(sel, -1)} disabled={sel === 0}>
                      ↑ הזזה למעלה
                    </SmallBtn>
                    <SmallBtn onClick={() => move(sel, 1)} disabled={sel === questions.length - 1}>
                      ↓ הזזה למטה
                    </SmallBtn>
                    <SmallBtn danger onClick={() => removeQuestion(sel)}>
                      ✕ מחיקת השאלה
                    </SmallBtn>
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2" role="group" aria-label="סוג השאלה">
                <KindBtn
                  on={!poll}
                  disabled={locked}
                  onClick={() => setPoll(false)}
                  title="שאלת חידון"
                  note="יש תשובה נכונה ונקודות"
                />
                <KindBtn
                  on={poll}
                  disabled={locked}
                  onClick={() => setPoll(true)}
                  title="שאלת סקר"
                  note="כל אחד בוחר, בלי נקודות"
                />
              </div>

              <textarea
                aria-label="נוסח השאלה"
                placeholder="כתבו כאן את השאלה"
                rows={2}
                maxLength={300}
                disabled={locked}
                value={q.text}
                onChange={(e) => patch({ text: e.target.value })}
                className={`${input} min-h-16 flex-1 resize-none !py-2 text-lg lg:max-h-40`}
              />

              {poll ? (
                <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
                  {q.options.map((o, k) => (
                    <AnswerField
                      key={k}
                      label={`תשובה ${k + 1}`}
                      value={o}
                      locked={locked}
                      onChange={(v) => setOption(k, v)}
                      onRemove={q.options.length > 2 ? () => removeOption(k) : undefined}
                    />
                  ))}
                  {!locked && q.options.length < 4 && (
                    <AddAnswer onClick={addOption}>+ הוספת תשובה</AddAnswer>
                  )}
                </div>
              ) : (
                <RightAndWrong draft={q} locked={locked} onChange={patch} />
              )}

              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div
                  className="grid min-w-0 grid-cols-6 items-center gap-1 sm:flex sm:gap-1.5"
                  role="group"
                  aria-label="זמן לתשובה, בשניות"
                >
                  <span className="col-span-6 shrink-0 text-sm text-ink-soft">
                    זמן לתשובה <span className="text-xs sm:block">בשניות</span>
                  </span>
                  {TIME_CHOICES.map((s) => (
                    <button
                      key={s}
                      disabled={locked}
                      aria-pressed={q.timeLimitSec === s}
                      aria-label={`${s} שניות`}
                      onClick={() => patch({ timeLimitSec: s })}
                      className={`min-h-11 w-full max-w-11 min-w-9 shrink sm:w-11 rounded-xl text-base transition ${q.timeLimitSec === s ? 'bg-sun font-bold text-midnight' : 'bg-mist-2 text-ink-soft hover:bg-haze'}`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                {sel === 0 && !poll && (
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-2xl bg-sun/25 px-3 text-sm">
                    <input
                      type="checkbox"
                      disabled={locked}
                      checked={q.practice}
                      onChange={(e) => patch({ practice: e.target.checked })}
                      className="h-5 w-5 shrink-0 accent-[#FFC93C]"
                    />
                    שאלת ניסיון, בלי נקודות
                  </label>
                )}
              </div>
            </>
          )}
        </Card>

        {/* What the caller hears and presses */}
        <Card dark className="flex min-h-0 flex-col gap-3 overflow-y-auto !p-4">
          <h2 className="font-display flex items-center gap-2 text-lg">
            <span aria-hidden="true">☎</span> מה המתקשר שומע
          </h2>
          <div className="flex flex-col gap-1 rounded-3xl bg-white/8 p-3 text-sm leading-relaxed text-lilac-soft">
            {callerPreview(q.options.length, practice).map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
          <h2 className="font-display text-lg">מה מקישים</h2>
          {q.mix && !poll ? (
            <p className="rounded-3xl bg-white/8 p-3 text-sm text-lilac-soft">
              המקש של כל תשובה ייקבע כשתשמרו, ואז הוא יופיע כאן.
            </p>
          ) : (
            <ol className="flex flex-col gap-2">
              {q.options.map((o, k) => (
                <li key={k} className="flex items-center gap-2 text-sm">
                  <KeyBadge n={k + 1} size="sm" />
                  <span className="min-w-0 truncate" dir="auto">
                    {o || '…'}
                  </span>
                  {q.correctOption === k + 1 && (
                    <span className="shrink-0 rounded-full bg-mint px-2 py-0.5 text-xs text-midnight">
                      ✓ נכונה
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
          <p className="text-xs text-lilac-soft">
            {practice
              ? 'שאלת ניסיון: המתקשר שומע אם צדק, והניקוד מתחיל מהשאלה הבאה.'
              : poll
                ? 'שאלת סקר: אין תשובה נכונה, והניקוד לא משתנה.'
                : 'תשובה נכונה ומהירה מקבלת יותר נקודות.'}
          </p>
        </Card>
      </div>
    </div>
  );
}

/** The colour of the part question i belongs to, if any. */
function partColor(questions: Draft[], i: number): string | undefined {
  for (let k = i; k >= 0; k--) {
    const p = questions[k]!.part;
    if (p) return PART_LOOK[p.theme].color;
  }
  return undefined;
}

/** One of the two big buttons above a question: a quiz question or a poll question. */
function KindBtn({
  on,
  disabled,
  onClick,
  title,
  note,
}: {
  on: boolean;
  disabled: boolean;
  onClick: () => void;
  title: string;
  note: string;
}) {
  return (
    <button
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`flex min-h-14 items-center gap-3 rounded-2xl border-2 px-3 py-1.5 text-right transition ${on ? 'border-midnight bg-midnight text-white' : 'border-lilac-line bg-white text-ink enabled:hover:bg-mist-2'}`}
    >
      <span
        aria-hidden="true"
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-sm ${on ? 'border-sun bg-sun text-midnight' : 'border-lilac-line'}`}
      >
        {on && '✓'}
      </span>
      <span>
        <span className="font-display block text-lg leading-tight">{title}</span>
        <span className={`block text-xs ${on ? 'text-lilac-soft' : 'text-ink-soft'}`}>{note}</span>
      </span>
    </button>
  );
}

/** An answer: its label above, and a button that deletes it. */
function AnswerField({
  label,
  value,
  locked,
  right = false,
  onChange,
  onRemove,
}: {
  label: string;
  value: string;
  locked: boolean;
  right?: boolean;
  onChange: (v: string) => void;
  onRemove?: () => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="px-2 text-sm text-ink-soft" aria-hidden="true">
        {right && '✓ '}
        {label}
      </span>
      <div className="flex items-center gap-1.5">
        <input
          aria-label={label}
          placeholder={right ? 'כתבו את התשובה הנכונה' : 'כתבו תשובה'}
          maxLength={80}
          disabled={locked}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${input} min-h-11 !py-1.5 ${right ? '!bg-mint/10' : ''}`}
          style={right ? { borderColor: KEY_COLORS[2] } : undefined}
        />
        {!locked && onRemove && (
          <button
            onClick={onRemove}
            className="min-h-11 shrink-0 rounded-xl px-2 text-sm text-danger hover:bg-[#FFF1EE]"
          >
            מחיקה
            <span className="sr-only"> של {label}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function AddAnswer({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="min-h-11 self-end rounded-2xl border-2 border-dashed border-violet px-4 text-violet hover:bg-mist-2"
    >
      {children}
    </button>
  );
}

/**
 * A quiz question: the right answer and up to 3 wrong ones, each in its own place. The system
 * mixes the keys the callers press when a new question is saved.
 */
function RightAndWrong({
  draft: q,
  locked,
  onChange,
}: {
  draft: Draft;
  locked: boolean;
  onChange: (p: Partial<Draft>) => void;
}) {
  const right = (q.correctOption ?? 1) - 1;
  const wrong = q.options.map((_, i) => i).filter((i) => i !== right);
  const set = (k: number, v: string) =>
    onChange({ options: q.options.map((o, i) => (i === k ? v : o)) });
  function removeWrong(k: number) {
    onChange({
      options: q.options.filter((_, i) => i !== k),
      correctOption: right + 1 - (k < right ? 1 : 0),
    });
  }
  return (
    <>
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        <AnswerField
          right
          label="התשובה הנכונה"
          value={q.options[right] ?? ''}
          locked={locked}
          onChange={(v) => set(right, v)}
        />
        {wrong.map((k, j) => (
          <AnswerField
            key={k}
            label={`תשובה שגויה ${j + 1}`}
            value={q.options[k] ?? ''}
            locked={locked}
            onChange={(v) => set(k, v)}
            onRemove={wrong.length > 1 ? () => removeWrong(k) : undefined}
          />
        ))}
        {/* The keys are mixed again on saving, so the new answer is not always last. */}
        {!locked && wrong.length < 3 && (
          <AddAnswer onClick={() => onChange({ options: [...q.options, ''], mix: true })}>
            + הוספת תשובה שגויה
          </AddAnswer>
        )}
      </div>
      {!locked && (
        <p className="rounded-2xl bg-mist px-3 py-1.5 text-sm text-ink-soft">
          <span aria-hidden="true">🔀</span> התשובות מתערבבות אוטומטית, ואין צורך לסדר אותן.
        </p>
      )}
    </>
  );
}

/** A part's coloured heading in the list, above its questions. Click it to edit the part. */
function PartHeader({
  part,
  number,
  on,
  onClick,
}: {
  part: NonNullable<Draft['part']>;
  number: number;
  on: boolean;
  onClick: () => void;
}) {
  const look = PART_LOOK[part.theme];
  return (
    <button
      onClick={onClick}
      aria-current={on ? 'true' : undefined}
      className={`mt-1 flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 py-1 text-right text-midnight ${on ? 'ring-3 ring-midnight ring-inset' : 'hover:brightness-105'}`}
      style={{ background: `color-mix(in srgb, ${look.color} 55%, white)` }}
    >
      <span aria-hidden="true">{look.emblem}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs">חלק {number}</span>
        <span className="block truncate text-sm font-bold" dir="auto">
          {part.title || 'חלק ללא שם'}
        </span>
      </span>
      <span className="shrink-0 text-xs underline">עריכת החלק</span>
    </button>
  );
}

/** Editing a part: its title, colour and where it starts. None of this changes a question. */
function PartPanel({
  part,
  number,
  first,
  onChange,
  onRemove,
  onUp,
  onDown,
  onDone,
}: {
  part: NonNullable<Draft['part']>;
  number: number;
  first: number;
  onChange: (p: NonNullable<Draft['part']>) => void;
  onRemove: () => void;
  onUp?: () => void;
  onDown?: () => void;
  onDone: () => void;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display me-auto text-xl">חלק {number}</h2>
        <SmallBtn danger onClick={onRemove}>
          ✕ ביטול החלק (השאלות נשארות)
        </SmallBtn>
      </div>
      <p className="rounded-2xl bg-mist px-3 py-2 text-sm text-ink-soft">
        חלק הוא קבוצת שאלות עם כותרת משלה. במשחק אפשר להציג את הכותרת על כל המסך לפני שהחלק מתחיל.
      </p>
      <div className="flex flex-col gap-1">
        <span className="px-2 text-sm text-ink-soft" aria-hidden="true">
          כותרת החלק
        </span>
        <textarea
          aria-label="כותרת החלק"
          placeholder="למשל: סבב פתיחה, שאלות על חגי תשרי"
          rows={2}
          maxLength={PART_TITLE_MAX}
          value={part.title}
          onChange={(e) => onChange({ ...part, title: e.target.value })}
          className={`${input} resize-none !py-2 text-lg font-bold`}
        />
      </div>
      <div className="flex flex-col gap-1" role="group" aria-label="צבע החלק">
        <span className="px-2 text-sm text-ink-soft">צבע החלק על המסך</span>
        <div className="grid grid-cols-3 gap-2 xl:grid-cols-6">
          {PART_THEMES.map((t) => {
            const l = PART_LOOK[t];
            const on = part.theme === t;
            return (
              <button
                key={t}
                aria-pressed={on}
                onClick={() => onChange({ ...part, theme: t })}
                className={`flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm text-midnight transition ${on ? 'font-bold ring-3 ring-midnight ring-inset' : 'hover:brightness-105'}`}
                style={{ background: `color-mix(in srgb, ${l.color} 55%, white)` }}
              >
                <span aria-hidden="true">{on ? '✓' : l.emblem}</span>
                {l.name}
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="me-auto px-2">
          החלק מתחיל ב<strong>שאלה {first}</strong>
        </span>
        <SmallBtn onClick={() => onUp?.()} disabled={!onUp}>
          ↑ להתחיל שאלה אחת קודם
        </SmallBtn>
        <SmallBtn onClick={() => onDown?.()} disabled={!onDown}>
          ↓ להתחיל שאלה אחת אחר כך
        </SmallBtn>
      </div>
      <Button className="shrink-0 self-start" onClick={onDone}>
        לעריכת שאלה {first}
      </Button>
    </>
  );
}

/** The message the projector shows under the winners. */
function FinalMessage({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <>
      <h2 className="font-display text-xl">הודעת סיום</h2>
      <p className="rounded-2xl bg-mist px-3 py-2 text-sm text-ink-soft">
        ההודעה מופיעה על המסך בסוף המשחק, מתחת למנצחים. בלי טקסט, לא תופיע הודעה.
      </p>
      <textarea
        aria-label="הודעת סיום"
        placeholder="למשל: תודה לכולם! נתראה בחידון הבא"
        rows={4}
        maxLength={FINAL_MESSAGE_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${input} resize-none text-lg`}
      />
      <span className="px-2 text-xs text-ink-soft">
        {value.length} מתוך {FINAL_MESSAGE_MAX} תווים
      </span>
    </>
  );
}

function SmallBtn({
  onClick,
  disabled,
  danger = false,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`min-h-11 rounded-xl px-3 text-sm transition disabled:opacity-40 ${danger ? 'bg-[#FFF1EE] text-danger enabled:hover:brightness-95' : 'bg-mist-2 text-ink enabled:hover:bg-haze'}`}
    >
      {children}
    </button>
  );
}
