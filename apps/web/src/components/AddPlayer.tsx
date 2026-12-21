'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { useDialogFocus } from '@/lib/use-dialog-focus';

/**
 * "+ Add player": the host types a name and a phone number. Without a game the caller goes on the
 * host's list (their name shows when they call); with a game they also join it at once and wait in
 * the waiting room until they call.
 */
export function AddPlayerButton({
  gameId,
  onAdded,
  className = '',
  label = '+ הוספת שחקן',
}: {
  gameId?: string;
  onAdded?: () => void;
  className?: string;
  label?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          className ||
          'flex min-h-11 items-center gap-2 rounded-full bg-mint px-4 py-2 font-medium text-midnight shadow-[0_4px_0_#1FA88A] transition hover:brightness-105 active:translate-y-0.5 active:shadow-none'
        }
      >
        {label}
      </button>
      {open && (
        <AddPlayerDialog
          gameId={gameId}
          onClose={(added) => {
            setOpen(false);
            if (added) onAdded?.();
          }}
        />
      )}
    </>
  );
}

function AddPlayerDialog({
  gameId,
  onClose,
}: {
  gameId?: string;
  onClose: (added: boolean) => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLFormElement>(null);
  useDialogFocus(boxRef);

  // Only once: the page behind renders again every moment of a game, and moving the focus each time
  // would pull the host out of the phone field while typing.
  const escape = useRef(() => undefined as void);
  escape.current = () => onClose(done !== null);
  useEffect(() => {
    nameRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') escape.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 1) return setErr('צריך לכתוב שם');
    if (phone.replace(/\D/g, '').length < 9) return setErr('מספר הטלפון לא מלא');
    setBusy(true);
    setErr(null);
    try {
      await api('/api/callers', {
        method: 'POST',
        body: { name: name.trim(), phone: phone.trim(), ...(gameId ? { gameId } : {}) },
      });
      setDone(name.trim());
      setName('');
      setPhone('');
      nameRef.current?.focus();
    } catch (e) {
      setErr(
        e instanceof Error && /phone/i.test(e.message)
          ? 'מספר הטלפון לא תקין'
          : e instanceof Error
            ? e.message
            : String(e),
      );
    } finally {
      setBusy(false);
    }
  }

  const input =
    'w-full rounded-full border-2 border-lilac-line bg-mist px-5 py-3 text-lg outline-none transition focus:border-violet focus:bg-white';
  return (
    <div
      className="dialog-fade fixed inset-0 z-50 flex items-center justify-center bg-midnight/50 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose(done !== null);
      }}
    >
      <form
        ref={boxRef}
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-player-title"
        className="dialog-pop w-full max-h-full max-w-md overflow-y-auto rounded-[36px] bg-white p-6 sm:p-8 text-center shadow-[0_30px_80px_rgba(22,15,51,0.35)]"
      >
        <span
          className="font-display mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-mint/40 text-3xl"
          aria-hidden="true"
        >
          👤
        </span>
        <h2 id="add-player-title" className="font-display text-2xl">
          {gameId ? 'הוספת שחקן למשחק' : 'הוספת מתקשר לרשימה'}
        </h2>
        <p className="mt-2 text-ink-soft">
          {gameId
            ? 'השחקן ייכנס למשחק עכשיו, וכשיתקשר יוכל לענות מיד.'
            : 'כשיתקשר, השם שלו יופיע על המסך.'}
        </p>
        {done && (
          <p role="status" className="dialog-pop mt-4 rounded-full bg-mint/30 px-4 py-2 text-sm">
            ✓ {done} נוסף/ה. אפשר להוסיף עוד.
          </p>
        )}
        <label className="mt-5 flex flex-col gap-1.5 text-right">
          <span className="px-2 text-sm text-ink-soft">שם</span>
          <input
            ref={nameRef}
            value={name}
            maxLength={40}
            dir="auto"
            placeholder="לדוגמה: משה כהן"
            onChange={(e) => {
              setName(e.target.value);
              setErr(null);
            }}
            className={input}
          />
        </label>
        <label className="mt-3 flex flex-col gap-1.5 text-right">
          <span className="px-2 text-sm text-ink-soft">טלפון</span>
          <input
            value={phone}
            maxLength={20}
            dir="ltr"
            inputMode="tel"
            placeholder="050-000-0000"
            onChange={(e) => {
              setPhone(e.target.value);
              setErr(null);
            }}
            className={`${input} text-right`}
          />
        </label>
        {err && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {err}
          </p>
        )}
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="font-display min-w-32 rounded-full bg-violet px-6 py-3 text-lg text-white shadow-[0_5px_0_#4B32B8] transition hover:bg-violet-deep active:translate-y-0.5 active:shadow-none disabled:opacity-60"
          >
            {busy ? 'מוסיפים…' : 'הוספה'}
          </button>
          <button
            type="button"
            onClick={() => onClose(done !== null)}
            className="min-w-28 rounded-full border-2 border-lilac-line bg-white px-6 py-3 text-lg text-ink transition hover:bg-mist-2"
          >
            {done ? 'סיום' : 'ביטול'}
          </button>
        </div>
      </form>
    </div>
  );
}
