'use client';

import { ask } from '@/components/Dialog';
import { CreateQuizSchema, FINAL_MESSAGE_MAX, type PartTheme } from '@klikerim/contracts';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode, type SVGProps } from 'react';
import { api } from '@/lib/api';
import { callerPreview } from '@/lib/caller-preview';
import type { QuizDetail } from '@/lib/types';
import { useUnsavedGuard } from '@/lib/unsaved';
import { CheckBurst } from './CheckBurst';
import { EndFields, KIND, kindOf, PartFields, QuestionFields } from './editor/Fields';
import { ScreenDemo, type Demo } from './editor/ScreenDemo';
import {
  CheckIcon,
  CopyIcon,
  EyeIcon,
  FlaskIcon,
  LayersIcon,
  ListIcon,
  MessageIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  TrashIcon,
} from './Icons';
import { PART_LOOK, PART_THEMES } from './Parts';
import { TopBar } from './TopBar';
import { TRIAL_LINE, useTrial } from './Trial';
import { ErrorNote } from './ui';

export interface Draft {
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

/** Nothing was written in the question or its answers: it is left out when the quiz is saved. */
const isEmpty = (d: Draft) => !d.text.trim() && d.options.every((o) => !o.trim());

/**
 * The questions without the empty ones. The part an empty question opened goes to the next question
 * that stays, unless that one opens a part itself. A quiz with nothing in it keeps one question.
 */
function withoutEmpty(questions: Draft[]): Draft[] {
  const kept: Draft[] = [];
  let part: Draft['part'] = null;
  for (const x of questions) {
    part = x.part ?? part;
    if (isEmpty(x)) continue;
    kept.push({ ...x, part });
    part = null;
  }
  return kept.length ? kept : questions.slice(0, 1);
}

/**
 * Two steps: the quiz's name, then its questions. The second fills one screen on wide screens: the
 * question list, the question (or part, or final message) being edited, and what the participants
 * will see and hear.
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
  const nameField = useRef<HTMLInputElement>(null);
  const [nameMissing, setNameMissing] = useState(false);
  const [sel, setSel] = useState(0);
  const [view, setView] = useState<View>('question');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const trial = useTrial();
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
  const practice = kindOf(q, sel) === 'trial';
  const hasTrial = kindOf(questions[0]!, 0) === 'trial';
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

  /** A new question at the end. */
  function addQuestion(asPoll: boolean) {
    setQuestions((qs) => [...qs, blank(asPoll)]);
    show(questions.length);
    setSaved(false);
  }

  /** The one trial question, always first in the game. */
  function addTrial() {
    if (hasTrial) return;
    setQuestions((qs) => [{ ...blank(), practice: true }, ...qs]);
    show(0);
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

  function removeQuestion(i: number) {
    if (questions.length === 1) return;
    setView('question');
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

  async function save() {
    const kept = withoutEmpty(questions);
    if (isEmpty(kept[0]!)) {
      setQuestions(kept);
      show(0);
      setErrors(['עוד לא נכתבה אף שאלה']);
      return;
    }
    if (kept.length !== questions.length) {
      setQuestions(kept);
      setSel(
        Math.max(
          0,
          kept.findIndex((x) => x.text === q.text),
        ),
      );
    }
    // New quiz questions get their answers mixed now, so the right one is not always key 1.
    const ready = kept.map((x) =>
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
      if (parsed.error.issues.some((i) => i.path[0] === 'title')) {
        setNameMissing(true);
        nameField.current?.focus();
      }
      if (typeof at === 'number') show(at, what === 'part' ? 'part' : 'question');
      setErrors(
        parsed.error.issues.map((i) => {
          const [a, n, f] = i.path;
          if (a === 'title') return 'חסר שם לחידון';
          if (a === 'finalMessage') return `הודעת הסיום ארוכה מדי (עד ${FINAL_MESSAGE_MAX} תווים)`;
          if (a === 'questions' && n === undefined) {
            return 'שאלת ניסיון לא נותנת נקודות. הוסיפו עוד שאלת חידון, או מחקו את שאלת הניסיון';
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

  const heard = callerPreview(q.options.length, practice);
  const demo: Demo =
    view === 'end'
      ? { kind: 'end', message: finalMessage }
      : view === 'part' && q.part
        ? { kind: 'part', ...q.part, number: partNumber(sel) }
        : { kind: 'question', text: q.text, options: q.options, poll, practice, n: sel + 1 };
  const kind = kindOf(q, sel);
  const solid =
    'flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium whitespace-nowrap transition disabled:opacity-60';

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 [@media(min-height:720px)]:gap-8">
      <h1 className="sr-only">{initial ? `עריכת חידון: ${title}` : 'חידון חדש'}</h1>
      <TopBar />

      {locked && (
        <p className="shrink-0 rounded-2xl bg-haze px-5 py-2 text-sm text-ink-soft">
          החידון כבר הופעל, ולכן השאלות נעולות. אפשר לשנות חלקים ואת ההודעה שבסוף, או ליצור עותק.
        </p>
      )}
      {errors.length > 0 && (
        <div className="shrink-0 overflow-y-auto lg:max-h-20">
          <ErrorNote>
            {errors.map((e, i) => (
              <span key={i} className="block text-sm">
                {e}
              </span>
            ))}
          </ErrorNote>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 lg:grid-cols-[230px_minmax(0,1fr)_210px] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[290px_minmax(0,1fr)_260px] xl:gap-10 2xl:grid-cols-[300px_minmax(0,1fr)_300px] 2xl:gap-16">
        {/* The list: parts, questions, final message */}
        <section aria-labelledby="game-list" className="flex min-h-0 flex-col gap-3">
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 rounded-3xl bg-white p-3 shadow-[0_6px_28px_rgba(75,50,184,0.08)]">
            <h2 id="game-list" className="font-display flex shrink-0 items-center gap-2 px-1.5">
              <ListIcon className="text-lg text-violet" /> השאלות במשחק
              <span className="ms-auto rounded-full bg-haze px-2.5 text-sm">
                {questions.length}
                <span className="sr-only"> שאלות</span>
              </span>
            </h2>
            <ol className="relative flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-0.5">
              {questions.map((x, i) => {
                const on = view === 'question' && i === sel;
                const { Icon, badge, word, ink } = KIND[kindOf(x, i)];
                const look = x.part && PART_LOOK[x.part.theme];
                return (
                  <li key={i} className="shrink-0">
                    {x.part && look && (
                      <button
                        type="button"
                        onClick={() => show(i, 'part')}
                        aria-current={view === 'part' && i === sel ? 'true' : undefined}
                        className={`mt-2 mb-1 flex h-9 w-full items-center gap-2 rounded-lg px-1.5 text-start text-sm transition ${view === 'part' && i === sel ? 'bg-haze' : 'hover:bg-mist'}`}
                        style={{ color: look.text }}
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs"
                          style={{ background: look.color, color: look.ink }}
                        >
                          {look.emblem}
                        </span>
                        <span className="truncate font-bold" dir="auto">
                          {x.part.title || 'חלק ללא שם'}
                        </span>
                        <span
                          aria-hidden="true"
                          className="h-px min-w-3 flex-1"
                          style={{ background: look.color }}
                        />
                        <span className="sr-only">, עריכת החלק</span>
                        <PencilIcon className="shrink-0 text-xs" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => show(i)}
                      aria-current={on ? 'true' : undefined}
                      className={`flex h-13 w-full items-center gap-3 rounded-xl px-2 text-start text-sm transition ${on ? 'bg-haze font-medium' : 'text-ink-soft hover:bg-mist'}`}
                    >
                      <span className="w-4 shrink-0 text-center text-xs">{i + 1}</span>
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-lg ${badge}`}
                      >
                        <Icon />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col leading-snug">
                        <span className="truncate" dir="auto">
                          {x.text || 'שאלה חדשה'}
                        </span>
                        <span className={`text-xs font-bold ${ink}`}>{word}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
          {!locked && questions.length < 100 && (
            <div
              role="group"
              aria-labelledby="add-to-game"
              className="grid shrink-0 grid-cols-2 gap-2"
            >
              <h2
                id="add-to-game"
                className="font-display col-span-2 flex items-center gap-2 px-1.5"
              >
                <PlusIcon className="text-lg text-violet" /> הוספה למשחק
              </h2>
              <Add Icon={KIND.quiz.Icon} badge={KIND.quiz.badge} onClick={() => addQuestion(false)}>
                שאלת חידון
              </Add>
              <Add Icon={KIND.poll.Icon} badge={KIND.poll.badge} onClick={() => addQuestion(true)}>
                שאלת סקר
              </Add>
              <Add Icon={LayersIcon} badge="bg-coral text-midnight" onClick={addPart}>
                חלק חדש
              </Add>
              <Add
                Icon={KIND.trial.Icon}
                badge={KIND.trial.badge}
                onClick={addTrial}
                disabled={hasTrial}
              >
                {hasTrial ? 'יש ניסיון' : 'שאלת ניסיון'}
              </Add>
            </div>
          )}
          <button
            type="button"
            onClick={() => setView('end')}
            aria-current={view === 'end' ? 'true' : undefined}
            className={`flex min-h-13 shrink-0 items-center gap-3 rounded-xl px-2 text-start text-sm transition ${view === 'end' ? 'bg-white font-medium shadow-[0_4px_16px_rgba(75,50,184,0.10)]' : 'hover:bg-white/60'}`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-midnight text-lg text-white">
              <MessageIcon />
            </span>
            <span className="flex min-w-0 flex-1 flex-col leading-snug">
              הודעה בסוף המשחק
              <span className="truncate text-xs text-ink-soft" dir="auto">
                {finalMessage.trim() || 'מה יופיע במסך בסיום? לחצו לכתיבה'}
              </span>
            </span>
          </button>
        </section>

        <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-col gap-4 max-lg:order-first">
          {/* The whole quiz: its name, to change in place, and saving it. */}
          <div role="group" aria-label="החידון" className="flex shrink-0 flex-col gap-1">
            <div className="flex items-baseline justify-between gap-3 px-1 text-xs">
              <label htmlFor="quiz-name" className="font-bold">
                שם החידון
              </label>
              <span role="status" className="relative text-ink-soft empty:hidden">
                {dirty ? (
                  'יש שינויים שעוד לא נשמרו'
                ) : saved ? (
                  <>
                    <CheckBurst size={36} />
                    <span className="sr-only">נשמר</span>
                  </>
                ) : null}
              </span>
            </div>
            <div className="flex gap-2.5 max-sm:flex-wrap">
              <div className="flex min-w-0 flex-1 items-center gap-1 max-sm:basis-full">
                <input
                  ref={nameField}
                  id="quiz-name"
                  autoFocus={!initial}
                  aria-invalid={nameMissing || undefined}
                  dir={title ? 'auto' : 'rtl'}
                  placeholder="איך קוראים לחידון?"
                  maxLength={120}
                  disabled={locked}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setNameMissing(false);
                    setSaved(false);
                  }}
                  className={`font-display h-11 min-w-0 flex-1 truncate rounded-xl border bg-white px-4 text-start text-lg ${nameMissing ? 'border-danger' : 'border-lilac-line'}`}
                />
                {/* Beside the text and never over it, whichever way the name is written. */}
                {!locked && (
                  <button
                    type="button"
                    aria-label="שינוי השם"
                    title="שינוי השם"
                    onClick={() => nameField.current?.select()}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg text-violet hover:bg-white"
                  >
                    <PencilIcon />
                  </button>
                )}
              </div>
              {(!locked || dirty) && (
                <button
                  type="button"
                  onClick={locked ? saveParts : save}
                  disabled={busy}
                  className={`${solid} bg-violet text-white shadow-[0_4px_0_#4B32B8] hover:brightness-110`}
                >
                  <CheckIcon className="text-lg" />
                  {busy ? 'שומרים…' : locked ? 'שמירת השינויים' : 'שמירת החידון'}
                </button>
              )}
              {locked && (
                <button
                  type="button"
                  onClick={duplicate}
                  disabled={busy}
                  className={`${solid} bg-sun text-midnight hover:brightness-105`}
                >
                  <CopyIcon /> עותק לעריכה
                </button>
              )}
              {initial && !locked && (
                <button
                  type="button"
                  onClick={remove}
                  title="מחיקת החידון כולו"
                  className={`${solid} relative bg-white !px-3 text-danger hover:bg-[#FFF1EE]`}
                >
                  <TrashIcon className="text-lg" />
                  <span className="lg:max-2xl:sr-only">מחיקת החידון</span>
                </button>
              )}
            </div>
          </div>

          {/* What is being edited. Its colour tells a poll or a trial question from a quiz one. */}
          <section
            aria-label="עריכה"
            className={`my-auto min-h-0 w-full overflow-y-auto rounded-3xl px-4 py-2.5 shadow-[0_6px_28px_rgba(75,50,184,0.08)] sm:px-7 [@media(min-height:640px)]:py-6 ${view === 'question' ? KIND[kind].tint : 'bg-white'}`}
          >
            <div className="flex flex-col gap-3.5 [@media(min-height:640px)]:gap-5">
              {view === 'end' ? (
                <EndFields
                  value={finalMessage}
                  onChange={(v) => {
                    setFinalMessage(v);
                    setSaved(false);
                  }}
                />
              ) : view === 'part' && q.part ? (
                <PartFields
                  part={q.part}
                  number={partNumber(sel)}
                  first={sel + 1}
                  onChange={(p) => setPartAt(sel, p)}
                  onRemove={() => {
                    setPartAt(sel, null);
                    setView('question');
                  }}
                />
              ) : (
                <QuestionFields
                  draft={q}
                  index={sel}
                  count={questions.length}
                  locked={locked}
                  canUp={sel > (hasTrial ? 1 : 0)}
                  canDown={sel < questions.length - 1}
                  onChange={patch}
                  onPoll={setPoll}
                  onMove={(d) => move(sel, d)}
                  onPart={q.part ? undefined : () => insertPart(sel)}
                  onRemove={() => removeQuestion(sel)}
                />
              )}
            </div>
          </section>
        </div>

        {/* What the participants will see, and what they hear. */}
        <aside aria-label="תצוגה מקדימה" className="flex min-h-0 flex-col gap-4">
          <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto lg:[&>:first-child]:mt-auto lg:[&>:last-child]:mb-auto">
            <section className="flex shrink-0 flex-col gap-3">
              <h2 className="flex items-center gap-2 text-sm font-medium">
                <EyeIcon className="text-lg text-violet" /> מה המשתתפים יראו
              </h2>
              <ScreenDemo demo={demo} />
            </section>
            {view === 'question' && (
              <section className="flex shrink-0 flex-col gap-1.5">
                <h2 className="flex items-center gap-2 text-sm font-medium">
                  <PhoneIcon className="text-lg text-violet" /> מה הם ישמעו בטלפון
                </h2>
                {heard.map((line, i) => (
                  <p key={i} className="text-xs leading-relaxed text-ink-soft">
                    {line}
                  </p>
                ))}
              </section>
            )}
          </div>
          {/* Trying the saved quiz for real, until the admin approves it. */}
          {(!initial || initial.canTry) && (
            <button
              type="button"
              disabled={!initial || dirty || busy || trial.busy}
              onClick={() => initial && void trial.start(initial.id)}
              className="flex shrink-0 items-center gap-3 rounded-2xl border-2 border-violet bg-white p-3 text-start transition enabled:hover:bg-haze disabled:border-lilac-line disabled:text-ink-soft"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sun text-xl text-midnight">
                <FlaskIcon />
              </span>
              <span className="flex min-w-0 flex-col leading-snug">
                <span className="font-display">{trial.busy ? 'פותחים…' : 'הפעלת משחק ניסיון'}</span>
                <span className="text-xs text-ink-soft">
                  {!initial || dirty ? 'שמרו את החידון, ואז אפשר לנסות' : TRIAL_LINE}
                </span>
              </span>
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}

/** One of the "add" buttons under the list. */
function Add({
  Icon,
  badge,
  disabled,
  onClick,
  children,
}: {
  badge: string;
  Icon: (p: SVGProps<SVGSVGElement>) => ReactNode;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="relative flex h-11 items-center gap-2 rounded-xl bg-white px-2 text-xs font-medium whitespace-nowrap shadow-[0_3px_12px_rgba(75,50,184,0.08)] transition enabled:hover:-translate-y-0.5 enabled:hover:shadow-[0_6px_18px_rgba(75,50,184,0.16)] disabled:opacity-50"
    >
      <span
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-base ${badge}`}
      >
        <Icon />
      </span>
      {!disabled && <span className="sr-only">הוספת </span>}
      {children}
      {!disabled && <PlusIcon className="ms-auto shrink-0 text-sm text-violet max-xl:hidden" />}
    </button>
  );
}
