'use client';

import { useEffect, useMemo, useState } from 'react';
import { CheckBurst } from '@/components/CheckBurst';
import { PlayName } from '@/components/PlayName';
import { Card, ErrorNote, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import type { Caller } from '@/lib/types';

const fmt = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium' });

/**
 * Everyone who called into one of the host's games. The host types the names shown on the
 * leaderboard (callers record their name on the first call), and deletes a caller on request.
 */
export default function CallersPage() {
  const [callers, setCallers] = useState<Caller[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');

  useEffect(() => {
    api<Caller[]>('/api/callers').then(setCallers, (e: Error) => setError(e.message));
  }, []);

  const shown = useMemo(() => {
    const f = filter.trim();
    if (!callers || !f) return callers;
    const digits = f.replace(/\D/g, '');
    return callers.filter(
      (c) =>
        (c.displayName ?? '').includes(f) ||
        (digits !== '' && (c.phone ?? '').replace(/\D/g, '').includes(digits)),
    );
  }, [callers, filter]);

  function replace(c: Caller) {
    setCallers((cs) => cs?.map((x) => (x.id === c.id ? c : x)) ?? null);
  }

  async function forget(c: Caller) {
    const who = c.displayName ?? c.phone ?? 'המתקשר';
    if (
      !confirm(
        `למחוק את ${who}? המספר, השם וההקלטה יימחקו לצמיתות. התשובות יישארו בתוצאות, בלי שם.`,
      )
    ) {
      return;
    }
    try {
      await api(`/api/callers/${c.id}`, { method: 'DELETE' });
      setCallers((cs) => cs?.filter((x) => x.id !== c.id) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function toggleBlock(c: Caller) {
    const who = c.displayName ?? c.phone ?? 'המתקשר';
    if (!c.blocked && !confirm(`לחסום את ${who}? שיחות מהמספר הזה ינותקו מיד, בכל המשחקים.`)) {
      return;
    }
    try {
      await api(`/api/callers/${c.id}/block`, { method: c.blocked ? 'DELETE' : 'POST', body: {} });
      replace({ ...c, blocked: !c.blocked });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl">מתקשרים</h1>
          <p className="mt-1 max-w-2xl text-ink-soft">
            כל מי שהשתתף במשחקים שלכם. בשיחה הראשונה כל מתקשר מקליט את שמו; הקלידו כאן את השם שיוצג
            בטבלת המובילים. בלי שם, יוצג מספר הטלפון.
          </p>
        </div>
        <input
          type="search"
          aria-label="חיפוש"
          placeholder="חיפוש לפי שם או מספר"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-64 rounded-full border-2 border-lilac-line bg-white px-5 py-2.5 outline-none focus:border-violet"
        />
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}
      {!callers && !error && <Spinner />}
      {callers?.length === 0 && (
        <Card className="py-12 text-center text-ink-soft">
          עוד אין מתקשרים. הם יופיעו כאן אחרי המשחק הראשון.
        </Card>
      )}

      {shown && shown.length > 0 && (
        <Card className="p-3">
          <ul className="flex flex-col">
            {shown.map((c) => (
              <CallerRow
                key={c.id}
                caller={c}
                onSaved={replace}
                onBlock={() => void toggleBlock(c)}
                onForget={() => void forget(c)}
              />
            ))}
          </ul>
        </Card>
      )}
      {callers && callers.length > 0 && shown?.length === 0 && (
        <p className="text-center text-ink-soft">אין מתקשרים שמתאימים לחיפוש</p>
      )}
    </div>
  );
}

function CallerRow({
  caller: c,
  onSaved,
  onBlock,
  onForget,
}: {
  caller: Caller;
  onSaved: (c: Caller) => void;
  onBlock: () => void;
  onForget: () => void;
}) {
  const [name, setName] = useState(c.displayName ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const changed = name.trim() !== (c.displayName ?? '');

  async function save() {
    if (!changed) return;
    setState('saving');
    try {
      onSaved(
        await api<Caller>(`/api/callers/${c.id}`, {
          method: 'PATCH',
          body: { displayName: name.trim() || null },
        }),
      );
      setState('saved');
    } catch {
      setState('error');
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-4 rounded-3xl px-4 py-3 transition hover:bg-mist">
      <span className="font-display flex w-36 shrink-0 flex-col text-ink-soft" dir="ltr">
        {c.phone}
        {c.blocked && (
          <span className="w-fit rounded-full bg-[#FFF1EE] px-2 text-xs text-danger" dir="rtl">
            חסום
          </span>
        )}
      </span>
      <form
        className="flex min-w-48 flex-1 items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          aria-label={`שם עבור ${c.phone ?? 'מתקשר'}`}
          placeholder="הקלידו שם…"
          maxLength={40}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setState('idle');
          }}
          onBlur={() => void save()}
          className="w-full rounded-full border-2 border-transparent bg-mist-2 px-4 py-2 outline-none transition focus:border-violet focus:bg-white"
        />
        {state === 'saved' && <CheckBurst size={28} />}
        {state === 'error' && <span className="text-sm text-danger">לא נשמר</span>}
      </form>
      {c.hasRecording ? (
        <PlayName participantId={c.id} />
      ) : (
        <span className="w-8 text-center text-ink-soft/50" title="אין הקלטה">
          –
        </span>
      )}
      <span className="w-24 text-sm text-ink-soft">{c.games} משחקים</span>
      <span className="w-28 text-sm text-ink-soft">
        {c.lastPlayedAt ? fmt.format(new Date(c.lastPlayedAt)) : ''}
      </span>
      <button
        onClick={onBlock}
        className="rounded-full px-3 py-1.5 text-sm text-ink-soft hover:bg-mist-2"
      >
        {c.blocked ? 'ביטול חסימה' : 'חסימה'}
      </button>
      <button
        onClick={onForget}
        className="rounded-full px-3 py-1.5 text-sm text-danger hover:bg-[#FFF1EE]"
      >
        מחיקה
      </button>
    </li>
  );
}
