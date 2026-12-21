'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Blobs } from '@/components/Blobs';
import { GoogleButton } from '@/components/GoogleButton';
import { StatementContact } from '@/components/StatementContact';
import { OwnerFooter } from '@/components/OwnerFooter';
import { Logo } from '@/components/Logo';
import { Button, ErrorNote } from '@/components/ui';
import { api, ApiError } from '@/lib/api';

/** Why a return from Google did not end inside. */
const GOOGLE_ERRORS: Record<string, string> = {
  pending: 'החשבון עדיין ממתין לאישור המנהל',
  cancelled: 'הכניסה עם גוגל בוטלה. אפשר לנסות שוב',
  failed: 'הכניסה עם גוגל לא הצליחה. נסו שוב',
};

function Heading() {
  return <h1 className="mb-8 text-center text-ink-soft">כניסה ללוח הבקרה של המנחה</h1>;
}

/** For an account the admin blocked: no screen of the system opens for it. */
function NoAccess({ email, onLeave }: { email: string | null; onLeave: () => void }) {
  async function leave() {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } finally {
      onLeave();
    }
  }
  return (
    <div role="alert" className="flex flex-col gap-4">
      <h1 className="font-display text-center text-3xl">אין לך גישה למערכת הזו</h1>
      {email && (
        <p className="text-center break-words">
          נכנסת עם <bdi className="break-all">{email}</bdi>
        </p>
      )}
      <p className="text-center">החשבון נחסם. לשאלות, פנו למנהל המערכת:</p>
      <StatementContact />
      <Button type="button" big onClick={() => void leave()}>
        כניסה עם חשבון אחר
      </Button>
    </div>
  );
}

function LoginForm() {
  const params = useSearchParams();
  const google = params.get('google');
  const googleError = google ? GOOGLE_ERRORS[google] : undefined;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(params.has('blocked') || google === 'blocked');

  // Back from Google with a session: go in from here, a page of our own (see google.controller).
  useEffect(() => {
    if (google === 'ok') window.location.replace('/quizzes');
  }, [google]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/login', { method: 'POST', body: { email, password } });
      const next = params.get('next');
      window.location.assign(
        next && next.startsWith('/') && !next.startsWith('//') ? next : '/quizzes',
      );
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      setBusy(false);
      if (code === 'BLOCKED') return setBlocked(true);
      setError(
        err instanceof ApiError && err.status === 429
          ? 'יותר מדי ניסיונות. נסו שוב בעוד דקה.'
          : err instanceof ApiError && err.status === 401
            ? 'האימייל או הסיסמה שגויים'
            : code === 'PENDING'
              ? 'החשבון עדיין ממתין לאישור המנהל'
              : 'משהו השתבש, נסו שוב',
      );
    }
  }

  const field =
    'w-full rounded-full border-2 border-lilac-line bg-mist px-5 py-3 text-lg outline-none transition focus:border-violet focus:bg-white';

  if (google === 'ok') {
    return (
      <p role="status" className="py-6 text-center text-lg">
        נכנסים…
      </p>
    );
  }
  if (blocked) {
    return (
      <NoAccess
        email={email || null}
        onLeave={() => {
          setPassword('');
          setBlocked(false);
          window.history.replaceState(null, '', '/login');
        }}
      />
    );
  }
  return (
    <>
      <Heading />
      {googleError && (
        <div className="mb-5">
          <ErrorNote>{googleError}</ErrorNote>
        </div>
      )}
      <GoogleButton />
      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="px-2 text-sm text-ink-soft">אימייל</span>
          <input
            type="email"
            dir="ltr"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="px-2 text-sm text-ink-soft">סיסמה</span>
          <input
            type="password"
            dir="ltr"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </label>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" big disabled={busy} className="mt-2">
          {busy ? 'נכנסים…' : 'כניסה'}
        </Button>
        <p className="text-center text-sm text-ink-soft">
          אין לכם חשבון?{' '}
          <Link
            href="/signup"
            className="inline-flex min-h-11 min-w-11 items-center justify-center font-medium text-violet underline underline-offset-4"
          >
            הרשמה
          </Link>
        </p>
      </form>
    </>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-6 sm:px-6">
      <Blobs />
      <main
        id="main"
        tabIndex={-1}
        className="animate-rise-in mt-auto w-full max-w-md rounded-[48px] bg-white p-6 sm:p-10 shadow-[0_20px_60px_rgba(75,50,184,0.15)]"
      >
        <div className="mb-3 flex flex-col items-center text-center">
          <Logo />
        </div>
        <Suspense fallback={<Heading />}>
          <LoginForm />
        </Suspense>
      </main>
      <OwnerFooter className="mt-auto" />
    </div>
  );
}
