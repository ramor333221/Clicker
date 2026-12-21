'use client';

import { ask } from '@/components/Dialog';
import { useEffect, useMemo, useState } from 'react';
import { CheckBurst } from '@/components/CheckBurst';
import { AddPlayerButton } from '@/components/AddPlayer';
import { ImportCallers } from '@/components/ImportCallers';
import { PlayName } from '@/components/PlayName';
import { Card, ErrorNote, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import type { Caller } from '@/lib/types';

const fmt = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium' });

/**
 * Everyone on the host's list or who called into one of the host's games. Names come from a list
 * (Excel/CSV) or are typed here; without a name the phone number shows. Deletes on request.
 */
export default function CallersPage() {
  const [callers, setCallers] = useState<Caller[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  /** Admin: which user's numbers to show; null shows everyone. */
  const [group, setGroup] = useState<string | null>(null);

  const [reload, setReload] = useState(0);
  useEffect(() => {
    api<Caller[]>('/api/callers').then(setCallers, (e: Error) => setError(e.message));
  }, [reload]);

  /** The admin's groups: one per user, biggest first, then numbers that belong to no one. */
  const groups = useMemo(() => {
    if (!callers?.some((c) => c.hosts)) return null;
    const by = new Map<string, { id: string; name: string; count: number }>();
    let none = 0;
    for (const c of callers) {
      if (!c.hosts?.length) none++;
      for (const h of c.hosts ?? []) {
        const g = by.get(h.id) ?? { ...h, count: 0 };
        g.count++;
        by.set(h.id, g);
      }
    }
    return { users: [...by.values()].sort((a, b) => b.count - a.count), none };
  }, [callers]);

  const shown = useMemo(() => {
    const f = filter.trim();
    const inGroup =
      group === null
        ? callers
        : callers?.filter((c) =>
            group === NO_USER ? !c.hosts?.length : c.hosts?.some((h) => h.id === group),
          );
    if (!inGroup || !f) return inGroup ?? null;
    const digits = f.replace(/\D/g, '');
    return inGroup.filter(
      (c) =>
        (c.displayName ?? '').includes(f) ||
        (digits !== '' && (c.phone ?? '').replace(/\D/g, '').includes(digits)),
    );
  }, [callers, filter, group]);

  function replace(c: Caller) {
    setCallers((cs) => cs?.map((x) => (x.id === c.id ? c : x)) ?? null);
  }

  async function forget(c: Caller) {
    const who = c.displayName ?? c.phone ?? 'המתקשר';
    const ok = await ask({
      title: `למחוק את ${who}?`,
      message: 'המספר, השם וההקלטה יימחקו לצמיתות. התשובות יישארו בתוצאות, בלי שם.',
      confirmText: 'מחיקה',
      danger: true,
    });
    if (!ok) return;
    try {
      await api(`/api/callers/${c.id}`, { method: 'DELETE' });
      setCallers((cs) => cs?.filter((x) => x.id !== c.id) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function toggleBlock(c: Caller) {
    const who = c.displayName ?? c.phone ?? 'המתקשר';
    if (
      !c.blocked &&
      !(await ask({
        title: `לחסום את ${who}?`,
        message: 'שיחות מהמספר הזה ינותקו מיד, בכל המשחקים.',
        confirmText: 'חסימה',
        danger: true,
      }))
    ) {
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
            המשתתפים מהרשימה שלכם וכל מי שהתקשר למשחקים שלכם. אפשר להוסיף כל מספר, גם אם הוא כבר
            ברשימה של משתמש אחר. השם שכאן יוצג במשחקים שלכם; בלי שם, יוצג מספר הטלפון.
          </p>
        </div>
        <AddPlayerButton label="+ הוספת מתקשר" onAdded={() => setReload((n) => n + 1)} />
        <input
          type="search"
          aria-label="חיפוש מתקשר לפי שם או מספר"
          placeholder="חיפוש לפי שם או מספר"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="w-64 max-w-full rounded-full border-2 border-lilac-line bg-white px-5 py-2.5 outline-none focus:border-violet"
        />
      </div>

      <ImportCallers onDone={() => setReload((n) => n + 1)} />

      {groups && (
        <div className="flex flex-col gap-3">
          <h2 className="font-display text-xl">לפי משתמשים</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="קבוצות לפי משתמש">
            <GroupChip
              label="כל המספרים"
              count={callers?.length ?? 0}
              active={group === null}
              onClick={() => setGroup(null)}
            />
            {groups.users.map((u) => (
              <GroupChip
                key={u.id}
                label={u.name}
                count={u.count}
                active={group === u.id}
                onClick={() => setGroup(u.id)}
              />
            ))}
            {groups.none > 0 && (
              <GroupChip
                label="ללא משתמש"
                count={groups.none}
                active={group === NO_USER}
                onClick={() => setGroup(NO_USER)}
              />
            )}
          </div>
        </div>
      )}

      {error && <ErrorNote>{error}</ErrorNote>}
      {!callers && !error && <Spinner />}
      {callers?.length === 0 && (
        <Card className="py-12 text-center text-ink-soft">
          עוד אין מתקשרים. הוסיפו מתקשר, טענו רשימה מאקסל, או שהם יופיעו כאן אחרי המשחק הראשון.
        </Card>
      )}

      {shown && shown.length > 0 && (
        <Card className="p-3">
          <ul className="flex flex-col">
            {shown.map((c) => (
              <CallerRow
                key={c.id}
                caller={c}
                showHosts={group === null}
                groupName={c.hosts?.find((h) => h.id === group)}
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

const NO_USER = '__none__';

function GroupChip({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-11 items-center gap-2 rounded-full border-2 px-4 py-2 transition ${
        active
          ? 'border-violet bg-violet text-white'
          : 'border-lilac-line bg-white text-ink hover:border-violet'
      }`}
    >
      <span>{label}</span>
      <span
        className={`rounded-full px-2 text-sm ${active ? 'bg-white/25' : 'bg-mist-2 text-ink-soft'}`}
      >
        {count}
      </span>
    </button>
  );
}

function CallerRow({
  caller: c,
  showHosts,
  groupName,
  onSaved,
  onBlock,
  onForget,
}: {
  caller: Caller;
  showHosts: boolean;
  /** Admin, in one user's group: that user's own name for the number. */
  groupName?: { name: string; callerName: string | null };
  onSaved: (c: Caller) => void;
  onBlock: () => void;
  onForget: () => void;
}) {
  const [name, setName] = useState(c.displayName ?? '');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const who = c.displayName ?? c.phone ?? 'מתקשר';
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
    <li className="flex flex-wrap items-center gap-4 rounded-3xl px-2 py-3 transition hover:bg-mist sm:px-4">
      <span className="font-display flex w-36 flex-col sm:shrink-0 text-ink-soft" dir="ltr">
        {c.phone}
        {c.blocked && (
          <span className="w-fit rounded-full bg-[#FFF1EE] px-2 text-xs text-danger" dir="rtl">
            חסום
          </span>
        )}
      </span>
      <form
        className="flex min-w-0 flex-1 basis-48 items-center gap-2"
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
          className="min-h-11 w-full rounded-full border-2 border-transparent bg-mist-2 px-4 py-2 outline-none transition focus:border-violet focus:bg-white"
        />
        <span role="status" className="relative shrink-0 text-sm text-danger empty:hidden">
          {state === 'saved' && (
            <>
              <CheckBurst size={28} />
              <span className="sr-only">השם נשמר</span>
            </>
          )}
          {state === 'error' && 'לא נשמר'}
        </span>
      </form>
      {groupName && (
        <span className="w-44 truncate text-sm text-ink-soft" title={`השם אצל ${groupName.name}`}>
          אצל {groupName.name}: <b className="text-ink">{groupName.callerName ?? '—'}</b>
        </span>
      )}
      {showHosts && c.hosts && (
        <span className="flex w-44 flex-wrap gap-1" title="שייך למשתמשים">
          {c.hosts.map((h) => (
            <span
              key={h.id}
              className="max-w-full truncate rounded-full bg-lilac/40 px-2 py-0.5 text-xs text-ink"
            >
              {h.name}
            </span>
          ))}
        </span>
      )}
      {c.hasRecording ? (
        <PlayName participantId={c.id} name={who} />
      ) : (
        <span className="relative w-11 text-center text-ink-soft" title="אין הקלטה">
          <span aria-hidden="true">–</span>
          <span className="sr-only">אין הקלטה</span>
        </span>
      )}
      <span className="w-24 text-sm text-ink-soft">{c.games} משחקים</span>
      <span className="w-28 text-sm text-ink-soft">
        {c.lastPlayedAt ? fmt.format(new Date(c.lastPlayedAt)) : ''}
      </span>
      <button
        onClick={onBlock}
        className="relative min-h-11 rounded-full px-3 py-1.5 text-sm text-ink-soft hover:bg-mist-2"
      >
        {c.blocked ? 'ביטול חסימה' : 'חסימה'}
        <span className="sr-only"> של {who}</span>
      </button>
      <button
        onClick={onForget}
        className="relative min-h-11 rounded-full px-3 py-1.5 text-sm text-danger hover:bg-[#FFF1EE]"
      >
        מחיקה
        <span className="sr-only"> של {who}</span>
      </button>
    </li>
  );
}
