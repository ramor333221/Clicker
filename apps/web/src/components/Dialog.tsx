'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useDialogFocus } from '@/lib/use-dialog-focus';

/**
 * The app's own dialogs, in place of the browser's confirm / alert / prompt:
 *   if (await ask({ title: 'למחוק?', danger: true })) ...
 *   await tell('נשמר');
 *   const p = await askText({ title: 'סיסמה חדשה', minLength: 10 });
 * <DialogHost /> (in the root layout) shows them one at a time.
 */

type Tone = 'danger' | 'warning' | 'info';

interface Base {
  title: string;
  message?: string;
  tone?: Tone;
}
export interface AskOptions extends Base {
  confirmText?: string;
  cancelText?: string;
  /** Shorthand for tone: 'danger' with a red confirm button. */
  danger?: boolean;
}
export interface AskTextOptions extends Base {
  label?: string;
  placeholder?: string;
  /** Text already in the box (e.g. the current name). */
  initial?: string;
  confirmText?: string;
  minLength?: number;
  /** Shown when the text is shorter than minLength. */
  tooShort?: string;
  ltr?: boolean;
}

type Request =
  | { kind: 'ask'; opts: AskOptions; resolve: (v: boolean) => void }
  | { kind: 'tell'; opts: Base; resolve: (v: void) => void }
  | { kind: 'text'; opts: AskTextOptions; resolve: (v: string | null) => void };

let queue: Request[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function push(r: Request) {
  queue = [...queue, r];
  emit();
}

export function ask(opts: AskOptions): Promise<boolean> {
  return new Promise((resolve) => push({ kind: 'ask', opts, resolve }));
}

export function tell(opts: Base | string): Promise<void> {
  const o = typeof opts === 'string' ? { title: opts } : opts;
  return new Promise((resolve) => push({ kind: 'tell', opts: o, resolve }));
}

export function askText(opts: AskTextOptions): Promise<string | null> {
  return new Promise((resolve) => push({ kind: 'text', opts, resolve }));
}

const ICON: Record<Tone, { bg: string; fg: string; glyph: string }> = {
  danger: { bg: 'bg-[#FFE5E0]', fg: 'text-danger', glyph: '!' },
  warning: { bg: 'bg-sun/40', fg: 'text-midnight', glyph: '?' },
  info: { bg: 'bg-lilac/40', fg: 'text-violet', glyph: 'i' },
};

export function DialogHost() {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const current = queue[0];
  if (!current) return null;

  const close = (value: unknown) => {
    queue = queue.slice(1);
    (current.resolve as (v: unknown) => void)(value);
    emit();
  };

  return <DialogView key={queue.length + current.opts.title} req={current} close={close} />;
}

function DialogView({ req, close }: { req: Request; close: (v: unknown) => void }) {
  const [text, setText] = useState(req.kind === 'text' ? (req.opts.initial ?? '') : '');
  const [err, setErr] = useState<string | null>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLFormElement>(null);
  useDialogFocus(boxRef);

  const tone: Tone =
    req.opts.tone ??
    (req.kind === 'ask' && req.opts.danger ? 'danger' : req.kind === 'ask' ? 'warning' : 'info');
  const icon = ICON[tone];
  const cancelValue = req.kind === 'ask' ? false : req.kind === 'text' ? null : undefined;

  useEffect(() => {
    (req.kind === 'text' ? inputRef.current : okRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close(cancelValue);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [req, close, cancelValue]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (req.kind === 'ask') return close(true);
    if (req.kind === 'tell') return close(undefined);
    const min = req.opts.minLength ?? 0;
    if (text.trim().length < min) {
      setErr(req.opts.tooShort ?? `צריך לפחות ${min} תווים`);
      return;
    }
    close(text);
  }

  const confirmText =
    req.kind === 'tell'
      ? 'הבנתי'
      : (req.opts.confirmText ?? (req.kind === 'ask' ? 'אישור' : 'שמירה'));
  const okTone =
    tone === 'danger'
      ? 'bg-danger text-white shadow-[0_5px_0_#9E2B1B] hover:brightness-110'
      : 'bg-violet text-white shadow-[0_5px_0_#4B32B8] hover:bg-violet-deep';

  return (
    <div
      className="dialog-fade fixed inset-0 z-50 flex items-center justify-center bg-midnight/50 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close(cancelValue);
      }}
    >
      <form
        ref={boxRef}
        onSubmit={submit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dlg-title"
        aria-describedby={req.opts.message ? 'dlg-message' : undefined}
        className="dialog-pop w-full max-h-full max-w-md overflow-y-auto rounded-[36px] bg-white p-6 sm:p-8 text-center shadow-[0_30px_80px_rgba(22,15,51,0.35)]"
      >
        <span
          className={`font-display mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full text-3xl ${icon.bg} ${icon.fg}`}
          aria-hidden="true"
        >
          {icon.glyph}
        </span>
        <h2 id="dlg-title" className="font-display text-2xl leading-snug">
          {req.opts.title}
        </h2>
        {req.opts.message && (
          <p id="dlg-message" className="mt-2 text-ink-soft">
            {req.opts.message}
          </p>
        )}

        {req.kind === 'text' && (
          <label className="mt-5 flex flex-col gap-1.5 text-right">
            {req.opts.label && <span className="px-2 text-sm text-ink-soft">{req.opts.label}</span>}
            <input
              ref={inputRef}
              aria-label={req.opts.label ? undefined : req.opts.title}
              aria-invalid={err !== null}
              value={text}
              dir={req.opts.ltr ? 'ltr' : 'auto'}
              placeholder={req.opts.placeholder}
              onChange={(e) => {
                setText(e.target.value);
                setErr(null);
              }}
              className="w-full rounded-full border-2 border-lilac-line bg-mist px-5 py-3 text-lg outline-none transition focus:border-violet focus:bg-white"
            />
            {err && (
              <span role="alert" className="px-2 text-sm text-danger">
                {err}
              </span>
            )}
          </label>
        )}

        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button
            ref={okRef}
            type="submit"
            className={`font-display min-w-32 rounded-full px-6 py-3 text-lg transition active:translate-y-0.5 active:shadow-none ${okTone}`}
          >
            {confirmText}
          </button>
          {req.kind !== 'tell' && (
            <button
              type="button"
              onClick={() => close(cancelValue)}
              className="min-w-28 rounded-full border-2 border-lilac-line bg-white px-6 py-3 text-lg text-ink transition hover:bg-mist-2"
            >
              {req.kind === 'ask' ? (req.opts.cancelText ?? 'ביטול') : 'ביטול'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
