'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ask, tell } from '@/components/Dialog';
import {
  ListIcon,
  LockIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  SkipIcon,
  SoundIcon,
  StopIcon,
  TrophyIcon,
  XIcon,
} from '@/components/Icons';
import { useSoundSwitch } from '@/components/ScreenFx';
import { api } from '@/lib/api';
import type { GameSnapshot, HostAction } from '@/lib/types';
import { useDialogFocus } from '@/lib/use-dialog-focus';

interface Main {
  icon: ReactNode;
  text: string;
  note?: string;
  run: () => void;
  tone: string;
}

const VIOLET = 'bg-violet text-white shadow-[0_5px_0_#4B32B8]';

/**
 * The game's buttons, right under the question. Above: the one big button that moves the game on,
 * with the one skip button beside it. Below: everything else, as a row of equal tiles.
 */
export function Controls({
  game,
  playable,
  busy: acting,
  act,
  reload,
}: {
  game: GameSnapshot;
  playable: boolean;
  busy: boolean;
  act: (action: HostAction | HostAction[], position?: number) => Promise<void>;
  reload: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState<'question' | 'answer' | null>(null);
  const busy = acting || saving;
  const sound = useSoundSwitch();
  const { status, question: q } = game;
  const lobby = status === 'LOBBY';
  const open = status === 'QUESTION_OPEN';
  const closed = status === 'QUESTION_CLOSED';
  const parts = game.parts ?? [];

  // The question to open next, and the part it starts (if any): its divider is shown first, and
  // stays on the projector until the host goes on to the question.
  const next = lobby || !q ? 1 : q.position + 1;
  const last = next > game.questionCount;
  const partAhead = parts.find((p) => p.position === next);
  const showPartFirst = !!partAhead && game.partScreen?.number !== partAhead.number;

  async function save(run: () => Promise<unknown>, failed: string) {
    setSaving(true);
    try {
      await run();
      await reload();
    } catch (e) {
      await tell({
        title: failed,
        message: e instanceof Error ? e.message : String(e),
        tone: 'danger',
      });
    } finally {
      setSaving(false);
    }
  }
  const showPart = (part: number) =>
    save(
      () =>
        api(`/api/games/${game.id}/part-screen`, { method: 'PUT', body: { part, seconds: null } }),
      'המסך לא התעדכן',
    );
  const sure = (title: string, message: string, confirmText: string, danger = false) =>
    ask({ title, message, confirmText, danger });

  function mainButton(): Main {
    if (!playable) {
      return {
        icon: <LockIcon />,
        text: 'אפשר לשחק רק אחרי אישור',
        note: 'הכפתור ייפתח לבד כשהמנהל יאשר',
        run: () => undefined,
        tone: 'bg-mist-2 text-ink-soft',
      };
    }
    if (status === 'PAUSED') {
      return {
        icon: <PlayIcon />,
        text: 'סיום ההפסקה והמשך המשחק',
        run: () => void act('RESUME'),
        tone: 'bg-mint text-midnight shadow-[0_5px_0_#1FA88A]',
      };
    }
    if (open) {
      return {
        icon: <StopIcon />,
        text: 'סגירת השאלה והצגת התוצאות',
        note: 'השאלה נסגרת גם לבד כשהזמן נגמר',
        run: () => void act('CLOSE'),
        tone: 'bg-sun text-midnight shadow-[0_5px_0_#C9962A]',
      };
    }
    if (last) {
      return {
        icon: <TrophyIcon />,
        text: game.mode === 'QUIZ' ? 'סיום המשחק והצגת המנצחים' : 'סיום הסקר',
        note: 'זו הייתה השאלה האחרונה',
        run: () => void act('END'),
        tone: VIOLET,
      };
    }
    if (partAhead && showPartFirst) {
      return {
        icon: <PlayIcon />,
        text: `הצגת הפתיחה של חלק ${partAhead.number}`,
        note: `במסך יופיע: ${partAhead.title.replace(/\s+/g, ' ').slice(0, 40)}`,
        run: () => void showPart(partAhead.number),
        tone: VIOLET,
      };
    }
    return {
      icon: <PlayIcon />,
      text: lobby ? 'התחלת המשחק: שאלה 1' : 'לשאלה הבאה',
      note: lobby ? undefined : `שאלה ${next} מתוך ${game.questionCount}`,
      run: () => void act('OPEN_NEXT'),
      tone: VIOLET,
    };
  }

  /** Leaves an open question at once; after a question, goes to any other one of the list. */
  function skipButton(): { text: string; note: string; run: () => Promise<void> | void } | null {
    if (!playable) return null;
    if (open && !last) {
      return {
        text: 'דילוג לשאלה הבאה',
        note: 'בלי להציג תוצאות',
        run: async () => {
          const ok = await sure(
            'לדלג לשאלה הבאה?',
            'השאלה הזו תיסגר עכשיו, בלי להציג את התוצאות. התשובות שכבר התקבלו נשמרות.',
            'דילוג',
          );
          if (!ok) return;
          if (partAhead) {
            await act('CLOSE');
            await showPart(partAhead.number);
          } else await act(['CLOSE', 'OPEN_NEXT']);
        },
      };
    }
    if (closed && game.questionCount > 1) {
      return {
        text: 'דילוג לשאלה אחרת',
        note: 'בוחרים מהרשימה',
        run: () => setPicking('question'),
      };
    }
    return null;
  }

  const main = mainButton();
  const skip = skipButton();
  const big =
    'flex min-h-16 min-w-0 items-center justify-center gap-3 rounded-2xl px-4 py-1.5 text-start leading-tight transition hover:brightness-105 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed';
  return (
    <div className="mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-4">
      <div data-main className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          disabled={busy || !playable}
          onClick={main.run}
          className={`${big} flex-[2] ${main.tone} ${busy ? 'opacity-60' : ''}`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/25 text-xl">
            {main.icon}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="font-display text-lg">{main.text}</span>
            {main.note && <span className="text-xs">{main.note}</span>}
          </span>
        </button>
        {skip && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void skip.run()}
            className={`${big} flex-1 bg-white text-violet-deep shadow-[0_5px_0_#C9BEF5] disabled:opacity-60`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-haze text-xl">
              <SkipIcon />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="font-display">{skip.text}</span>
              <span className="text-xs">{skip.note}</span>
            </span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap justify-center gap-2.5">
        {playable && partAhead && showPartFirst && (lobby || closed) && (
          <Small icon={<SkipIcon />} disabled={busy} onClick={() => void act('OPEN_NEXT')}>
            ישר לשאלה {next}, בלי הפתיחה
          </Small>
        )}
        {playable && lobby && game.questionCount > 1 && (
          <Small icon={<ListIcon />} disabled={busy} onClick={() => setPicking('question')}>
            התחלה משאלה אחרת
          </Small>
        )}
        {(open || closed) && game.mode === 'QUIZ' && q?.correctOption != null && (
          <Small icon={<PencilIcon />} disabled={busy} onClick={() => setPicking('answer')}>
            תיקון התשובה הנכונה
          </Small>
        )}
        {playable && (open || closed) && (
          <Small icon={<PauseIcon />} disabled={busy} onClick={() => void act('PAUSE')}>
            יציאה להפסקה
          </Small>
        )}
        {playable && (open || closed) && (
          <Small
            icon={<XIcon />}
            danger
            disabled={busy}
            onClick={() =>
              void sure(
                'לבטל את השאלה הזו?',
                'התשובות אליה לא ייספרו, והניקוד יחושב מחדש.',
                'ביטול השאלה',
                true,
              ).then((ok) => ok && void act('VOID'))
            }
          >
            ביטול השאלה הזו
          </Small>
        )}
        <Small
          icon={<SoundIcon off={!sound.on} />}
          highlight={!sound.on}
          disabled={false}
          onClick={sound.toggle}
        >
          {sound.on ? 'השתקת הצלילים' : 'הפעלת הצלילים'}
        </Small>
        <Small
          icon={<StopIcon />}
          danger
          disabled={busy}
          onClick={() =>
            void sure(
              lobby ? 'לבטל את המשחק?' : 'לסיים את המשחק עכשיו?',
              lobby ? 'המשחק ייסגר, והקוד שלו לא יעבוד יותר.' : 'השאלות שנשארו לא יישאלו.',
              lobby ? 'כן, לבטל' : 'סיום המשחק',
              true,
            ).then((ok) => ok && void act('END'))
          }
        >
          {lobby ? 'ביטול המשחק' : 'סיום המשחק עכשיו'}
        </Small>
      </div>

      {picking === 'question' && (
        <QuestionPicker
          game={game}
          onClose={() => setPicking(null)}
          onPick={(n) => {
            setPicking(null);
            void act('OPEN_AT', n);
          }}
        />
      )}
      {picking === 'answer' && q && (
        <Picker
          title="מה התשובה הנכונה?"
          note="הניקוד של כל מי שענה יחושב מחדש מיד."
          items={q.options.map((o, i) => ({
            n: i + 1,
            text: o,
            on: q.correctOption === i + 1 ? '✓ מסומנת עכשיו' : undefined,
          }))}
          onClose={() => setPicking(null)}
          onPick={(option) => {
            setPicking(null);
            if (option === q.correctOption) return;
            void save(
              () =>
                api(`/api/games/${game.id}/questions/${q.id}/correct`, {
                  method: 'PUT',
                  body: { option },
                }),
              'התשובה לא שונתה',
            );
          }}
        />
      )}
    </div>
  );
}

/** One of the lesser buttons: a white tile, all the same size. */
function Small({
  icon,
  danger = false,
  highlight = false,
  disabled,
  onClick,
  children,
}: {
  icon: ReactNode;
  danger?: boolean;
  /** Asks to be pressed. */
  highlight?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex max-w-40 min-w-20 flex-1 flex-col items-center gap-1.5 rounded-2xl bg-white px-1.5 py-2.5 text-xs leading-tight [@media(max-height:640px)]:min-h-11 [@media(max-height:640px)]:flex-row [@media(max-height:640px)]:justify-center [@media(max-height:640px)]:py-1.5 font-medium shadow-[0_4px_16px_rgba(75,50,184,0.08)] transition enabled:hover:-translate-y-0.5 enabled:hover:shadow-[0_8px_22px_rgba(75,50,184,0.16)] disabled:cursor-not-allowed disabled:opacity-50 ${danger ? 'text-danger' : 'text-ink'}`}
    >
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-base ${danger ? 'bg-coral/20' : highlight ? 'bg-sun' : 'bg-haze'}`}
      >
        {icon}
      </span>
      {children}
    </button>
  );
}

/** Any question of the game, by its text; callers who already answered it are not asked again. */
function QuestionPicker({
  game,
  onPick,
  onClose,
}: {
  game: GameSnapshot;
  onPick: (n: number) => void;
  onClose: () => void;
}) {
  const [texts, setTexts] = useState<string[]>([]);
  const { id } = game;
  const now = game.question?.position ?? 0;
  useEffect(() => {
    api<{ questions: { text: string }[] }>(`/api/games/${id}/order`).then(
      (r) => setTexts(r.questions.map((x) => x.text)),
      () => undefined, // the numbers alone are enough to choose by
    );
  }, [id]);
  return (
    <Picker
      title="איזו שאלה לפתוח?"
      note="השאלה נפתחת מיד. מי שכבר ענה עליה לא יישאל שוב."
      items={Array.from({ length: game.questionCount }, (_, i) => ({
        n: i + 1,
        text: texts[i] ?? `שאלה ${i + 1}`,
        on: i + 1 === now ? '✓ השאלה הנוכחית' : i + 1 === now + 1 ? 'הבאה בתור' : undefined,
        heading: game.parts?.find((p) => p.position === i + 1)?.title,
      }))}
      onPick={onPick}
      onClose={onClose}
    />
  );
}

/**
 * A dialog with a numbered list to choose one item from, scrolled to the marked one. `on` is a note
 * beside an item, `heading` a title above it.
 */
function Picker({
  title,
  note,
  items,
  onPick,
  onClose,
}: {
  title: string;
  note: string;
  items: { n: number; text: string; on?: string; heading?: string }[];
  onPick: (n: number) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const marked = useRef<HTMLLIElement>(null);
  const first = items.find((x) => x.on)?.n;
  // Again when the texts arrive: they change the height of what is above.
  const texts = items.map((x) => x.text).join();
  useEffect(() => {
    // In braces: newer browsers return a promise here, which React would take for a cleanup.
    marked.current?.scrollIntoView({ block: 'center' });
  }, [texts]);
  const close = useRef(onClose);
  close.current = onClose;
  useDialogFocus(box);
  useEffect(() => {
    cancel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div
      className="dialog-fade fixed inset-0 z-50 flex items-center justify-center bg-midnight/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby="picker-title"
        className="dialog-pop flex max-h-full w-full max-w-lg flex-col gap-3 rounded-[32px] bg-white p-5"
      >
        <h2 id="picker-title" className="font-display text-2xl">
          {title}
        </h2>
        <p className="text-sm text-ink-soft">{note}</p>
        <ol className="flex min-h-0 flex-col gap-1.5 overflow-y-auto p-1">
          {items.map((x) => (
            <li key={x.n} ref={x.n === first ? marked : undefined}>
              {x.heading && (
                <p className="px-3 pt-3 pb-1.5 text-sm font-bold text-violet" dir="auto">
                  {x.heading}
                </p>
              )}
              <button
                type="button"
                onClick={() => onPick(x.n)}
                className={`flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 py-2 text-start transition hover:bg-haze ${x.on?.startsWith('✓') ? 'bg-mint/30' : x.on ? 'bg-haze' : 'bg-mist'}`}
              >
                <span className="font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-sm">
                  {x.n}
                </span>
                <span className="min-w-0 flex-1" dir="auto">
                  {x.text}
                </span>
                {x.on && <span className="shrink-0 text-xs">{x.on}</span>}
              </button>
            </li>
          ))}
        </ol>
        <button
          ref={cancel}
          type="button"
          onClick={onClose}
          className="min-h-11 shrink-0 rounded-full border-2 border-lilac-line hover:bg-mist-2"
        >
          חזרה בלי לשנות
        </button>
      </div>
    </div>
  );
}
