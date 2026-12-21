'use client';

import { FINAL_MESSAGE_MAX, PART_TITLE_MAX, type PartTheme } from '@klikerim/contracts';
import { useState, type ReactNode } from 'react';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CapIcon,
  ChartIcon,
  CheckIcon,
  ClockIcon,
  LayersIcon,
  MessageIcon,
  PlusIcon,
  ShuffleIcon,
  TrashIcon,
  TrophyIcon,
  XIcon,
} from '../Icons';
import { PART_LOOK, PART_THEMES } from '../Parts';
import type { Draft } from '../QuizEditor';

const TIME_CHOICES = [10, 15, 20, 30, 45, 60];

const field =
  'w-full rounded-xl border border-lilac-line bg-white px-4 outline-none transition placeholder:text-ink-soft/80 focus:border-violet focus:ring-2 focus:ring-violet/20 disabled:opacity-70';

/** How each kind of question looks in the editor: its colour, icon and name. */
export const KIND = {
  quiz: {
    name: 'שאלת חידון',
    word: 'חידון',
    Icon: TrophyIcon,
    tint: 'bg-white',
    badge: 'bg-violet text-white',
    ink: 'text-violet-deep',
  },
  poll: {
    name: 'שאלת סקר',
    word: 'סקר',
    Icon: ChartIcon,
    tint: 'bg-[#ECFBF6]',
    badge: 'bg-mint text-midnight',
    ink: 'text-[#0D5F4D]',
  },
  trial: {
    name: 'שאלת ניסיון',
    word: 'ניסיון',
    Icon: CapIcon,
    tint: 'bg-[#FFF9E8]',
    badge: 'bg-sun text-midnight',
    ink: 'text-[#6F4C00]',
  },
} as const;

/** `i` is the question's place: only the first one can be the trial question. */
export const kindOf = (q: Draft, i: number): keyof typeof KIND =>
  q.correctOption === null ? 'poll' : i === 0 && q.practice ? 'trial' : 'quiz';

/** Step one of a new quiz: only its name. */
export function TitleStep({
  value,
  isNew,
  onChange,
  onNext,
}: {
  value: string;
  isNew: boolean;
  onChange: (v: string) => void;
  onNext: () => void;
}) {
  const [missing, setMissing] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center py-6">
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) onNext();
          else setMissing(true);
        }}
        className="flex w-full max-w-lg flex-col gap-6 rounded-[32px] bg-white p-8 shadow-[0_10px_40px_rgba(75,50,184,0.10)] sm:p-10"
      >
        {isNew && (
          <ol className="flex items-center justify-center gap-3 text-sm" aria-label="שלבים">
            <li className="flex items-center gap-2" aria-current="step">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-violet text-xs text-white">
                1
              </span>
              השם
            </li>
            <li className="h-px w-10 bg-lilac-line" aria-hidden="true" />
            <li className="flex items-center gap-2 text-ink-soft">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-mist-2 text-xs">
                2
              </span>
              השאלות
            </li>
          </ol>
        )}
        <div className="text-center">
          <h2 className="font-display text-2xl">איך קוראים לחידון?</h2>
          <p className="mt-1 text-sm text-ink-soft">השם יופיע על המסך של המשתתפים</p>
        </div>
        <div>
          <input
            autoFocus
            aria-label="כותרת"
            aria-invalid={missing || undefined}
            aria-describedby={missing ? 'title-missing' : undefined}
            placeholder="למשל: חידון פרשת השבוע"
            maxLength={120}
            value={value}
            onChange={(e) => {
              setMissing(false);
              onChange(e.target.value);
            }}
            className={`${field} h-12 text-center text-lg`}
          />
          {missing && (
            <p id="title-missing" role="alert" className="mt-2 text-center text-sm text-danger">
              צריך לכתוב שם כדי להמשיך
            </p>
          )}
        </div>
        <button
          type="submit"
          className="font-display h-12 rounded-xl bg-violet text-lg text-white transition hover:bg-violet-deep"
        >
          {isNew ? 'המשך לשאלות' : 'חזרה לשאלות'}
        </button>
      </form>
    </div>
  );
}

/** Everything about one question. The card's colour and icon tell which kind it is. */
export function QuestionFields({
  draft: q,
  index,
  count,
  locked,
  canUp,
  canDown,
  onChange,
  onPoll,
  onMove,
  onPart,
  onRemove,
}: {
  draft: Draft;
  index: number;
  count: number;
  locked: boolean;
  canUp: boolean;
  canDown: boolean;
  onChange: (p: Partial<Draft>) => void;
  onPoll: (on: boolean) => void;
  onMove: (d: -1 | 1) => void;
  /** Starts a new part at this question; absent when one already starts here. */
  onPart?: () => void;
  onRemove: () => void;
}) {
  const kind = kindOf(q, index);
  const poll = kind === 'poll';
  const k = KIND[kind];
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="font-display flex items-center gap-2 text-lg">
          <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${k.badge}`}>
            <k.Icon />
          </span>
          {kind === 'trial' ? k.name : `שאלה ${index + 1}`}
        </h2>
        {kind !== 'trial' && (
          <div
            role="group"
            aria-label="סוג השאלה"
            className="flex rounded-xl bg-white p-1 text-sm ring-1 ring-lilac-line"
          >
            {(['quiz', 'poll'] as const).map((x) => {
              const { Icon } = KIND[x];
              return (
                <button
                  key={x}
                  type="button"
                  aria-pressed={kind === x}
                  disabled={locked}
                  onClick={() => onPoll(x === 'poll')}
                  className={`flex h-9 items-center gap-1.5 rounded-lg px-3 transition ${kind === x ? KIND[x].badge : 'text-ink-soft enabled:hover:bg-mist'}`}
                >
                  <Icon /> {KIND[x].word}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {kind !== 'quiz' && (
        <p className="text-sm text-ink-soft">
          {poll
            ? 'בסקר אין תשובה נכונה ואין נקודות. כל אחד בוחר מה שהוא חושב.'
            : 'שאלה אחת להתנסות בתחילת המשחק, בלי נקודות.'}
        </p>
      )}

      <textarea
        aria-label="נוסח השאלה"
        placeholder={poll ? 'מה רוצים לשאול את המשתתפים?' : 'כתבו כאן את השאלה'}
        rows={2}
        maxLength={300}
        disabled={locked}
        value={q.text}
        onChange={(e) => onChange({ text: e.target.value })}
        className={`${field} resize-none py-2.5`}
      />

      {poll ? (
        <Answers
          items={q.options.map((value, i) => ({
            at: i,
            value,
            label: `תשובה ${i + 1}`,
            icon: <span className="font-display">{i + 1}</span>,
            tone: 'rounded-full border-2 border-mint-deep bg-white',
          }))}
          fixed={0}
          locked={locked}
          options={q.options}
          addLabel="הוספת תשובה"
          onSet={(options) => onChange({ options })}
          onAdd={() => onChange({ options: [...q.options, ''] })}
          onRemove={(i) =>
            onChange({ options: q.options.filter((_, x) => x !== i), wasRight: undefined })
          }
        />
      ) : (
        <RightAndWrong draft={q} locked={locked} onChange={onChange} />
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <div
          role="group"
          aria-label="זמן לתשובה, בשניות"
          className="flex flex-wrap items-center gap-1"
        >
          <span className="me-2 flex items-center gap-1.5 text-ink-soft">
            <ClockIcon /> שניות לתשובה
          </span>
          {TIME_CHOICES.map((s) => (
            <button
              key={s}
              type="button"
              disabled={locked}
              aria-pressed={q.timeLimitSec === s}
              aria-label={`${s} שניות`}
              onClick={() => onChange({ timeLimitSec: s })}
              className={`h-9 w-10 rounded-lg transition ${q.timeLimitSec === s ? 'bg-midnight text-white' : 'text-ink-soft enabled:hover:bg-haze'}`}
            >
              {s}
            </button>
          ))}
        </div>
        {!poll && !locked && (
          <span className="flex items-center gap-1.5 text-ink-soft">
            <ShuffleIcon /> התשובות מתערבבות לבד
          </span>
        )}
      </div>

      {(onPart || (!locked && count > 1)) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-lilac-line/60 pt-4">
          {!locked && count > 1 && kind !== 'trial' && (
            <>
              <Tool disabled={!canUp} onClick={() => onMove(-1)}>
                <ArrowUpIcon /> העלאה ברשימה
              </Tool>
              <Tool disabled={!canDown} onClick={() => onMove(1)}>
                <ArrowDownIcon /> הורדה ברשימה
              </Tool>
            </>
          )}
          {onPart && (
            <Tool onClick={onPart}>
              <LayersIcon /> חלק חדש מכאן
            </Tool>
          )}
          {!locked && count > 1 && (
            <Tool danger onClick={onRemove}>
              <TrashIcon /> מחיקה
            </Tool>
          )}
        </div>
      )}
    </>
  );
}

interface AnswerItem {
  /** Its place in the question's options. */
  at: number;
  value: string;
  label: string;
  icon: ReactNode;
  tone: string;
}

function Answers({
  items,
  options,
  fixed,
  locked,
  addLabel,
  onSet,
  onAdd,
  onRemove,
}: {
  items: AnswerItem[];
  options: string[];
  /** How many answers at the start can't be deleted (the right one). The rest can, above two. */
  fixed: number;
  locked: boolean;
  addLabel: string;
  onSet: (options: string[]) => void;
  onAdd: () => void;
  onRemove: (at: number) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
      {items.map((x, i) => (
        <div key={x.at} className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`flex h-8 w-8 shrink-0 items-center justify-center text-midnight ${x.tone}`}
          >
            {x.icon}
          </span>
          <input
            aria-label={x.label}
            placeholder={x.label}
            maxLength={80}
            disabled={locked}
            value={x.value}
            onChange={(e) => onSet(options.map((o, j) => (j === x.at ? e.target.value : o)))}
            className={`${field} h-10 min-w-0 text-sm`}
          />
          {!locked && options.length > 2 && i >= fixed && (
            <Tool danger label={`מחיקת ${x.label}`} onClick={() => onRemove(x.at)}>
              <TrashIcon />
            </Tool>
          )}
        </div>
      ))}
      {!locked && options.length < 4 && (
        <button
          type="button"
          onClick={onAdd}
          className="flex h-10 items-center gap-2 rounded-xl px-2 text-sm text-violet transition hover:bg-haze"
        >
          <PlusIcon /> {addLabel}
        </button>
      )}
    </div>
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
  return (
    <Answers
      items={[
        {
          at: right,
          value: q.options[right] ?? '',
          label: 'התשובה הנכונה',
          icon: <CheckIcon />,
          tone: 'rounded-full bg-mint',
        },
        ...wrong.map((at, j) => ({
          at,
          value: q.options[at] ?? '',
          label: `תשובה שגויה ${j + 1}`,
          icon: <XIcon />,
          tone: 'rounded-full bg-coral/40',
        })),
      ]}
      fixed={1}
      locked={locked}
      options={q.options}
      addLabel="הוספת תשובה שגויה"
      onSet={(options) => onChange({ options })}
      // The keys are mixed again on saving, so the new answer is not always last.
      onAdd={() => onChange({ options: [...q.options, ''], mix: true })}
      onRemove={(at) =>
        onChange({
          options: q.options.filter((_, i) => i !== at),
          correctOption: right + 1 - (at < right ? 1 : 0),
        })
      }
    />
  );
}

/** Editing a part: its title and colour. None of this changes a question. */
export function PartFields({
  part,
  number,
  first,
  onChange,
  onRemove,
}: {
  part: { title: string; theme: PartTheme };
  number: number;
  first: number;
  onChange: (p: { title: string; theme: PartTheme }) => void;
  onRemove: () => void;
}) {
  const look = PART_LOOK[part.theme];
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display flex flex-1 items-center gap-2 text-lg">
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-lg"
            style={{ background: look.color, color: look.ink }}
          >
            {look.emblem}
          </span>
          חלק {number}
        </h2>
        <Tool danger onClick={onRemove}>
          <TrashIcon /> ביטול החלק
        </Tool>
      </div>
      <p className="text-sm text-ink-soft">
        כותרת שמופיעה על כל המסך לפני שאלה {first}. ביטול החלק לא מוחק שאלות.
      </p>
      <textarea
        aria-label="כותרת החלק"
        placeholder="למשל: סבב פתיחה"
        rows={3}
        maxLength={PART_TITLE_MAX}
        value={part.title}
        onChange={(e) => onChange({ ...part, title: e.target.value })}
        className={`${field} resize-none py-3 text-lg`}
      />
      <div role="group" aria-label="צבע החלק" className="flex flex-wrap items-start gap-4">
        {PART_THEMES.map((t) => {
          const l = PART_LOOK[t];
          const on = part.theme === t;
          return (
            <button
              key={t}
              type="button"
              aria-pressed={on}
              onClick={() => onChange({ ...part, theme: t })}
              className="flex w-14 flex-col items-center gap-1.5 text-xs"
            >
              <span
                aria-hidden="true"
                className={`flex h-11 w-11 items-center justify-center rounded-xl text-lg transition ${on ? 'ring-2 ring-midnight ring-offset-2' : 'hover:scale-105'}`}
                style={{ background: l.color, color: l.ink }}
              >
                {l.emblem}
              </span>
              <span className={on ? 'font-bold' : 'text-ink-soft'}>{l.name}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/** The message the projector shows under the winners. */
export function EndFields({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <>
      <h2 className="font-display flex items-center gap-2 text-lg">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-haze">
          <MessageIcon />
        </span>
        הודעה בסוף המשחק
      </h2>
      <p className="text-sm text-ink-soft">
        מופיעה על המסך בסוף המשחק, מתחת למנצחים. אפשר להשאיר ריק.
      </p>
      <textarea
        aria-label="הודעה בסוף המשחק"
        placeholder="למשל: תודה לכולם! נתראה בחידון הבא"
        rows={4}
        maxLength={FINAL_MESSAGE_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${field} resize-none py-3 text-lg`}
      />
      <span className="text-xs text-ink-soft">
        {value.length} מתוך {FINAL_MESSAGE_MAX} תווים
      </span>
    </>
  );
}

/** A quiet button for a side action. With only an icon inside, `label` says what it does. */
function Tool({
  label,
  danger = false,
  disabled,
  onClick,
  children,
}: {
  label?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm transition disabled:opacity-35 ${label ? '' : danger ? 'bg-coral/15' : 'bg-violet/8'} ${danger ? 'text-danger enabled:hover:bg-coral/25' : 'text-ink enabled:hover:bg-haze'}`}
    >
      {children}
    </button>
  );
}
