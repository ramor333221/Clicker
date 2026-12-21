'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ask, tell } from '@/components/Dialog';
import { api } from '@/lib/api';
import type { GameSnapshot, HostAction } from '@/lib/types';
import { useDialogFocus } from '@/lib/use-dialog-focus';

interface Main {
  text: string;
  note?: string;
  run: () => void;
  tone: string;
}

const VIOLET = 'bg-violet text-white shadow-[0_5px_0_#4B32B8]';

/**
 * The game's buttons, always at the bottom of the main panel. Above: the one big button that moves
 * the game on, with the skip button beside it. Below: everything else, all in one size.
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
  // The next part that starts later than the next question.
  const laterPart = closed ? parts.find((p) => p.position > next) : undefined;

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
        text: '🔒 אפשר לשחק רק אחרי אישור',
        note: 'הכפתור ייפתח לבד כשהמנהל יאשר',
        run: () => undefined,
        tone: 'bg-mist-2 text-ink-soft',
      };
    }
    if (status === 'PAUSED') {
      return {
        text: '▶ סיום ההפסקה והמשך המשחק',
        run: () => void act('RESUME'),
        tone: 'bg-mint text-midnight shadow-[0_5px_0_#1FA88A]',
      };
    }
    if (open) {
      return {
        text: '■ סגירת השאלה והצגת התוצאות',
        note: 'השאלה נסגרת גם לבד כשהזמן נגמר',
        run: () => void act('CLOSE'),
        tone: 'bg-sun text-midnight shadow-[0_5px_0_#C9962A]',
      };
    }
    if (last) {
      return {
        text: game.mode === 'QUIZ' ? '🏆 סיום המשחק והצגת המנצחים' : '🏁 סיום הסקר',
        note: 'זו הייתה השאלה האחרונה',
        run: () => void act('END'),
        tone: VIOLET,
      };
    }
    if (partAhead && showPartFirst) {
      return {
        text: `▶ הצגת הפתיחה של חלק ${partAhead.number}`,
        note: `במסך יופיע: ${partAhead.title.replace(/\s+/g, ' ').slice(0, 40)}`,
        run: () => void showPart(partAhead.number),
        tone: VIOLET,
      };
    }
    return {
      text: lobby ? '▶ התחלת המשחק: שאלה 1' : '▶ לשאלה הבאה',
      note: lobby ? undefined : `שאלה ${next} מתוך ${game.questionCount}`,
      run: () => void act('OPEN_NEXT'),
      tone: VIOLET,
    };
  }

  /** Leaves an open question at once; after a question, passes over the one that follows. */
  function skipButton(): { text: string; note: string; run: () => Promise<void> } | null {
    if (!playable || last) return null;
    if (open) {
      return {
        text: '⏭ דילוג לשאלה הבאה',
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
    if (closed && next < game.questionCount) {
      return {
        text: `⏭ דילוג על שאלה ${next}`,
        note: `ישר לשאלה ${next + 1}`,
        run: async () => {
          const ok = await sure(
            `לדלג על שאלה ${next}?`,
            `שאלה ${next} לא תישאל, ומיד תיפתח שאלה ${next + 1}.`,
            'דילוג',
          );
          if (ok) await act('OPEN_AT', next + 1);
        },
      };
    }
    return null;
  }

  const main = mainButton();
  const skip = skipButton();
  const big =
    'flex min-h-16 min-w-0 flex-col items-center justify-center rounded-3xl px-4 py-2 text-center leading-tight transition hover:brightness-105 active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed';
  return (
    <div className="flex shrink-0 flex-col gap-3 border-t-2 border-mist-2 pt-3">
      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          disabled={busy || !playable}
          onClick={main.run}
          className={`${big} flex-[2] ${main.tone} ${busy ? 'opacity-60' : ''}`}
        >
          <span className="font-display text-xl">{main.text}</span>
          {main.note && <span className="text-sm">{main.note}</span>}
        </button>
        {skip && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void skip.run()}
            className={`${big} flex-1 border-2 border-violet bg-white text-violet hover:bg-mist disabled:opacity-60`}
          >
            <span className="font-display text-lg">{skip.text}</span>
            <span className="text-sm">{skip.note}</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
        {playable && partAhead && showPartFirst && (lobby || closed) && (
          <Small disabled={busy} onClick={() => void act('OPEN_NEXT')}>
            ישר לשאלה {next}, בלי הפתיחה
          </Small>
        )}
        {playable && laterPart && (
          <Small
            disabled={busy}
            onClick={() =>
              void sure(
                `לדלג לחלק ${laterPart.number}?`,
                `השאלות שלפניו לא יישאלו, ומיד תיפתח שאלה ${laterPart.position}: הראשונה ב"${laterPart.title}".`,
                'דילוג',
              ).then((ok) => ok && void act('OPEN_AT', laterPart.position))
            }
          >
            ⏭ דילוג לחלק {laterPart.number}
          </Small>
        )}
        {playable && (lobby || closed) && game.questionCount > 1 && (
          <Small disabled={busy} onClick={() => setPicking('question')}>
            {lobby ? 'התחלה משאלה אחרת' : 'בחירת שאלה אחרת'}
          </Small>
        )}
        {(open || closed) && game.mode === 'QUIZ' && q?.correctOption != null && (
          <Small disabled={busy} onClick={() => setPicking('answer')}>
            תיקון התשובה הנכונה
          </Small>
        )}
        {playable && (open || closed) && (
          <Small disabled={busy} onClick={() => void act('PAUSE')}>
            ❚❚ יציאה להפסקה
          </Small>
        )}
        {playable && (open || closed) && (
          <Small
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
            on: q.correctOption === i + 1 ? 'מסומנת עכשיו' : undefined,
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

/** One of the lesser buttons: all the same size. */
function Small({
  danger = false,
  disabled,
  onClick,
  children,
}: {
  danger?: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`min-h-11 rounded-2xl border-2 bg-white px-2 py-1 text-sm leading-tight font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${danger ? 'border-danger-line text-danger hover:bg-[#FFF1EE]' : 'border-lilac-line text-ink hover:bg-mist-2'}`}
    >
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
        on: game.question?.position === i + 1 ? 'השאלה הנוכחית' : undefined,
      }))}
      onPick={onPick}
      onClose={onClose}
    />
  );
}

/** A dialog with a numbered list to choose one item from. `on` is a note on the current one. */
function Picker({
  title,
  note,
  items,
  onPick,
  onClose,
}: {
  title: string;
  note: string;
  items: { n: number; text: string; on?: string }[];
  onPick: (n: number) => void;
  onClose: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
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
        <ol className="flex min-h-0 flex-col gap-2 overflow-y-auto p-1">
          {items.map((x) => (
            <li key={x.n}>
              <button
                type="button"
                onClick={() => onPick(x.n)}
                className={`flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 py-2 text-start transition hover:bg-haze ${x.on ? 'bg-mint/30' : 'bg-mist'}`}
              >
                <span className="font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-sm">
                  {x.n}
                </span>
                <span className="min-w-0 flex-1" dir="auto">
                  {x.text}
                </span>
                {x.on && <span className="shrink-0 text-xs">✓ {x.on}</span>}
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
