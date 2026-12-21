'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Blobs } from '@/components/Blobs';
import { GoogleButton } from '@/components/GoogleButton';
import { OwnerFooter } from '@/components/OwnerFooter';
import { Logo } from '@/components/Logo';
import { Button, ErrorNote } from '@/components/ui';
import { api, ApiError } from '@/lib/api';

const MIN_PASSWORD = 10;

/** Anyone may open an account and starts at once; opening a game needs the admin. */
export default function SignupPage() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      setError(`הסיסמה צריכה להיות באורך ${MIN_PASSWORD} תווים לפחות`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/signup', { method: 'POST', body: { name, email, password } });
      window.location.assign('/quizzes');
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 429
          ? 'יותר מדי ניסיונות. נסו שוב בעוד דקה.'
          : err instanceof ApiError && err.code === 'EMAIL_TAKEN'
            ? err.message
            : err instanceof ApiError && err.status === 400
              ? 'בדקו את הפרטים: שם של 2 אותיות לפחות ואימייל תקין'
              : 'משהו השתבש, נסו שוב',
      );
      setBusy(false);
    }
  }

  const field =
    'w-full rounded-full border-2 border-lilac-line bg-mist px-5 py-3 text-lg outline-none transition focus:border-violet focus:bg-white';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 py-6 sm:px-6">
      <Blobs />
      <main
        id="main"
        tabIndex={-1}
        className="animate-rise-in mt-auto w-full max-w-md rounded-[48px] bg-white p-6 sm:p-10 shadow-[0_20px_60px_rgba(75,50,184,0.15)]"
      >
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Logo />
          <h1 className="font-display text-2xl">הרשמה</h1>
          <p className="text-ink-soft">
            נרשמים ומתחילים ליצור חידונים. רק פתיחת משחק דורשת אישור של המנהל.
          </p>
        </div>
        <GoogleButton />
        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="px-2 text-sm text-ink-soft">שם</span>
            <input
              autoComplete="name"
              required
              minLength={2}
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={field}
            />
          </label>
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
            <span className="px-2 text-sm text-ink-soft">סיסמה ({MIN_PASSWORD} תווים לפחות)</span>
            <input
              type="password"
              dir="ltr"
              autoComplete="new-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={field}
            />
          </label>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" big disabled={busy} className="mt-2">
            {busy ? 'נרשמים…' : 'הרשמה'}
          </Button>
          <p className="text-center text-sm text-ink-soft">
            כבר יש לכם חשבון?{' '}
            <Link
              href="/login"
              className="inline-flex min-h-11 min-w-11 items-center justify-center font-medium text-violet underline underline-offset-4"
            >
              כניסה
            </Link>
          </p>
        </form>
      </main>
      <OwnerFooter className="mt-auto" />
    </div>
  );
}
