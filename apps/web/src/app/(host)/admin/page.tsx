'use client';

import { useUnsavedGuard } from '@/lib/unsaved';
import { ask, askText, tell } from '@/components/Dialog';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { DeleteGameButton } from '@/components/DeleteGame';
import { ShieldIcon } from '@/components/Icons';
import { Button, Card, ErrorNote, ModePill, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { ADMIN_CHANGED_EVENT, useMe } from '@/lib/me';
import { formatPhoneNumber } from '@/lib/public-info';
import type { AdminGame, AdminUser } from '@/lib/types';

const fmt = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium', timeStyle: 'short' });
const day = new Intl.DateTimeFormat('he-IL', { dateStyle: 'medium' });
const REFRESH_MS = 30_000;
const MIN_PASSWORD = 10;

const statusText: Record<AdminUser['status'], [string, string]> = {
  PENDING: ['ממתין לאישור', 'bg-sun text-midnight'],
  ACTIVE: ['פעיל', 'bg-mint/50 text-midnight'],
  BLOCKED: ['חסום', 'bg-[#FFF1EE] text-danger'],
};

/** The admin's page: approve each game a host opens (for 30 days) and manage every account. */
export default function AdminPage() {
  const me = useMe();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [games, setGames] = useState<AdminGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [u, g] = await Promise.all([
        api<AdminUser[]>('/api/admin/users'),
        api<AdminGame[]>('/api/admin/games'),
      ]);
      setUsers(u);
      setGames(g);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [load]);

  /** Runs an admin action, then reloads the lists and the badge. */
  async function run(
    key: string,
    path: string,
    method = 'POST',
    body?: unknown,
    question?: string,
  ) {
    if (question && !(await ask({ title: question, danger: true, confirmText: 'כן' }))) return;
    setBusy(key);
    setError(null);
    try {
      await api(path, { method, ...(body !== undefined ? { body } : {}) });
      window.dispatchEvent(new Event(ADMIN_CHANGED_EVENT));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  if (me && !me.isAdmin) return <ErrorNote>הדף הזה מיועד למנהל בלבד</ErrorNote>;
  if (!users || !games) return error ? <ErrorNote>{error}</ErrorNote> : <Spinner />;

  const pendingGames = games.filter((g) => g.approval === 'PENDING');
  const approvedGames = games.filter((g) => g.approval === 'APPROVED');

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display flex items-center gap-3 text-4xl">
          <ShieldIcon className="text-violet" /> ניהול
        </h1>
        <p className="mt-1 text-ink-soft">
          ניהול משתמשים, ואישור כל משחק שנפתח. משתמשים נרשמים בלי אישור. אישור משחק תקף ל-30 יום.
        </p>
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <Card className={pendingGames.length > 0 ? 'border-2 border-sun' : ''}>
        <h2 className="font-display mb-3 text-xl">
          בקשות לפתיחת משחק {pendingGames.length > 0 && `(${pendingGames.length})`}
        </h2>
        {pendingGames.length === 0 ? (
          <p className="text-ink-soft">אין בקשות ממתינות</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {pendingGames.map((g) => (
              <li
                key={g.id}
                className="flex flex-wrap items-center gap-3 rounded-3xl bg-mist px-5 py-3"
              >
                <span className="flex flex-1 flex-col">
                  <span className="flex items-center gap-2">
                    <Link
                      href={`/games/${g.id}`}
                      className="font-display text-lg inline-flex min-h-11 items-center hover:text-violet"
                    >
                      {g.title}
                    </Link>
                    <ModePill mode={g.mode} />
                  </span>
                  <span className="text-sm text-ink-soft">
                    {g.owner} · {g.questionCount} שאלות · {fmt.format(new Date(g.createdAt))}
                  </span>
                </span>
                <Button
                  tone="mint"
                  disabled={busy !== null}
                  onClick={() => run(`g${g.id}`, `/api/admin/games/${g.id}/approve`)}
                >
                  ✓ אישור ל-30 יום
                  <span className="sr-only"> של {g.title}</span>
                </Button>
                <Button
                  tone="danger"
                  disabled={busy !== null}
                  onClick={() =>
                    run(
                      `g${g.id}`,
                      `/api/admin/games/${g.id}/reject`,
                      'POST',
                      undefined,
                      `לדחות את המשחק "${g.title}"? הוא ייסגר.`,
                    )
                  }
                >
                  דחייה
                  <span className="sr-only"> של {g.title}</span>
                </Button>
                <DeleteGameButton
                  compact
                  id={g.id}
                  title={g.title}
                  running
                  onDeleted={() => void load()}
                />
              </li>
            ))}
          </ul>
        )}
      </Card>

      {approvedGames.length > 0 && (
        <Card>
          <h2 className="font-display mb-3 text-xl">משחקים מאושרים</h2>
          <ul className="flex flex-col gap-2">
            {approvedGames.map((g) => (
              <li
                key={g.id}
                className="flex flex-wrap items-center gap-3 rounded-3xl bg-mist px-5 py-3"
              >
                <span className="flex flex-1 flex-col">
                  <Link
                    href={`/games/${g.id}`}
                    className="font-display text-lg inline-flex min-h-11 items-center hover:text-violet"
                  >
                    {g.title}
                  </Link>
                  <span className="text-sm text-ink-soft">{g.owner}</span>
                </span>
                <span
                  className={`rounded-full px-3 py-1 text-sm ${g.expired ? 'bg-[#FFF1EE] text-danger' : 'bg-mint/40'}`}
                >
                  {g.expired
                    ? 'פג תוקף'
                    : `בתוקף עד ${day.format(new Date(g.approvedUntil ?? g.createdAt))}`}
                </span>
                <Button
                  tone="ghost"
                  disabled={busy !== null}
                  onClick={() => run(`g${g.id}`, `/api/admin/games/${g.id}/approve`)}
                >
                  חידוש ל-30 יום
                  <span className="sr-only"> של {g.title}</span>
                </Button>
                <DeleteGameButton
                  compact
                  id={g.id}
                  title={g.title}
                  running
                  onDeleted={() => void load()}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="font-display mb-3 text-xl">משתמשים</h2>
        <ul className="flex flex-col gap-2">
          {users.map((u) => (
            <UserRow key={u.id} u={u} self={u.email === me?.email} busy={busy !== null} run={run} />
          ))}
        </ul>
      </Card>

      <AddUser busy={busy !== null} run={run} />

      <MyContact
        phone={users.find((u) => u.isAdmin && u.email === me?.email)?.phone ?? null}
        busy={busy !== null}
        run={run}
      />
    </div>
  );
}

type Run = (
  key: string,
  path: string,
  method?: string,
  body?: unknown,
  ask?: string,
) => Promise<void>;

function UserRow({ u, self, busy, run }: { u: AdminUser; self: boolean; busy: boolean; run: Run }) {
  const [label, cls] = statusText[u.status];
  const who = u.name ?? u.email;
  const k = `u${u.id}`;
  const base = `/api/admin/users/${u.id}`;

  function rename() {
    void askText({
      title: `שם עבור ${u.email}`,
      label: 'השם שיוצג במקום האימייל',
      initial: u.name ?? '',
      minLength: 2,
      tooShort: 'השם צריך להיות באורך 2 תווים לפחות',
      confirmText: 'שמירה',
    }).then((name) => {
      if (name !== null) void run(k, `${base}/name`, 'PUT', { name: name.trim() });
    });
  }

  function newPassword() {
    void askText({
      title: `סיסמה חדשה עבור ${who}`,
      label: `${MIN_PASSWORD} תווים לפחות`,
      minLength: MIN_PASSWORD,
      tooShort: `הסיסמה צריכה להיות באורך ${MIN_PASSWORD} תווים לפחות`,
      ltr: true,
    }).then((p) => {
      if (p !== null) void run(k, `${base}/password`, 'POST', { password: p });
    });
  }

  return (
    <li className="flex flex-wrap items-center gap-3 rounded-3xl bg-mist px-5 py-3">
      <span className="flex flex-1 flex-col">
        <span className="font-medium">
          {u.name ?? <span className="text-ink-soft">ללא שם</span>}
          {u.isAdmin && (
            <span className="ms-2 rounded-full bg-midnight px-2 py-0.5 text-xs text-white">
              מנהל
            </span>
          )}
        </span>
        <span className="text-sm text-ink-soft" dir="ltr">
          {u.email}
          {u.phone && ` · ${formatPhoneNumber(u.phone)}`}
        </span>
      </span>
      <span className="text-sm text-ink-soft">
        {u.quizzes} חידונים{u.liveGames > 0 && ` · ${u.liveGames} משחקים פתוחים`}
      </span>
      {(!u.isAdmin || self) && (
        <Button tone="ghost" disabled={busy} onClick={rename}>
          ✎ שם
          <span className="sr-only"> של {who}</span>
        </Button>
      )}
      {!u.isAdmin && <span className={`rounded-full px-3 py-1 text-sm ${cls}`}>{label}</span>}
      {!u.isAdmin && (
        <span className="flex flex-wrap gap-2">
          {u.status === 'PENDING' && (
            <Button tone="mint" disabled={busy} onClick={() => run(k, `${base}/approve`)}>
              ✓ אישור
              <span className="sr-only"> של {who}</span>
            </Button>
          )}
          {u.status === 'ACTIVE' && (
            <Button
              tone="ghost"
              disabled={busy}
              onClick={() =>
                run(
                  k,
                  `${base}/block`,
                  'POST',
                  undefined,
                  `לחסום את ${who}? המשחקים הפתוחים שלו ייסגרו.`,
                )
              }
            >
              חסימה
              <span className="sr-only"> של {who}</span>
            </Button>
          )}
          {u.status === 'BLOCKED' && (
            <Button tone="ghost" disabled={busy} onClick={() => run(k, `${base}/unblock`)}>
              ביטול חסימה
              <span className="sr-only"> של {who}</span>
            </Button>
          )}
          {u.status !== 'PENDING' && (
            <Button tone="ghost" disabled={busy} onClick={newPassword}>
              סיסמה חדשה
              <span className="sr-only"> עבור {who}</span>
            </Button>
          )}
          <Button
            tone="danger"
            disabled={busy}
            onClick={() =>
              run(
                k,
                base,
                'DELETE',
                undefined,
                u.status === 'PENDING'
                  ? `לדחות את הבקשה של ${who}?`
                  : `למחוק את ${who} עם כל החידונים והמשחקים שלו? אי אפשר לבטל.`,
              )
            }
          >
            {u.status === 'PENDING' ? 'דחייה' : 'מחיקה'}
            <span className="sr-only"> של {who}</span>
          </Button>
        </span>
      )}
    </li>
  );
}

function AddUser({ busy, run }: { busy: boolean; run: Run }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      void tell({
        title: 'הסיסמה קצרה מדי',
        message: `הסיסמה צריכה להיות באורך ${MIN_PASSWORD} תווים לפחות`,
        tone: 'danger',
      });
      return;
    }
    await run('add', '/api/admin/users', 'POST', { name, email, password });
    setName('');
    setEmail('');
    setPassword('');
  }

  const field =
    'min-h-11 w-60 max-w-full rounded-full border-2 border-lilac-line bg-mist px-4 py-2 outline-none transition focus:border-violet focus:bg-white';
  return (
    <Card>
      <h2 className="font-display mb-1 text-xl">הוספת משתמש</h2>
      <p className="mb-4 text-sm text-ink-soft">החשבון פעיל מיד. מסרו למשתמש את הסיסמה.</p>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <label className="flex max-w-full flex-col gap-1">
          <span className="px-2 text-sm text-ink-soft">שם</span>
          <input
            required
            minLength={2}
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={field}
          />
        </label>
        <label className="flex max-w-full flex-col gap-1">
          <span className="px-2 text-sm text-ink-soft">אימייל</span>
          <input
            required
            type="email"
            dir="ltr"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
        </label>
        <label className="flex max-w-full flex-col gap-1">
          <span className="px-2 text-sm text-ink-soft">סיסמה ({MIN_PASSWORD} תווים לפחות)</span>
          <input
            required
            type="text"
            dir="ltr"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </label>
        <Button type="submit" disabled={busy}>
          הוספה
        </Button>
      </form>
    </Card>
  );
}

/** The admin's own phone, shown to hosts on the login page and while a game waits. */
function MyContact({ phone, busy, run }: { phone: string | null; busy: boolean; run: Run }) {
  const [value, setValue] = useState(phone ?? '');
  useEffect(() => setValue(phone ?? ''), [phone]);
  const dirty = value.trim() !== (phone ?? '').trim();
  useUnsavedGuard(dirty);
  return (
    <Card>
      <h2 className="font-display mb-1 text-xl">פרטי הקשר שלי</h2>
      <p className="mb-4 text-sm text-ink-soft">
        מוצגים למשתמשים בדף הכניסה ובזמן שמשחק ממתין לאישור.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run('contact', '/api/admin/contact', 'PUT', { phone: value });
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="flex max-w-full flex-col gap-1">
          <span className="px-2 text-sm text-ink-soft">טלפון</span>
          <input
            type="tel"
            dir="ltr"
            placeholder="054-000-0000"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="min-h-11 w-60 max-w-full rounded-full border-2 border-lilac-line bg-mist px-4 py-2 outline-none transition focus:border-violet focus:bg-white"
          />
        </label>
        <Button type="submit" tone={dirty ? 'primary' : 'ghost'} disabled={busy}>
          שמירה
        </Button>
        {dirty && <span className="text-sm text-ink-soft">● לא נשמר</span>}
      </form>
    </Card>
  );
}
