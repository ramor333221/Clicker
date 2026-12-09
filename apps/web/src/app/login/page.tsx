'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { Blobs } from '@/components/Blobs';
import { Logo } from '@/components/Logo';
import { Button, ErrorNote } from '@/components/ui';
import { api, ApiError } from '@/lib/api';

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      setError(
        err instanceof ApiError && err.status === 429
          ? 'יותר מדי ניסיונות. נסו שוב בעוד דקה.'
          : err instanceof ApiError && err.status === 401
            ? 'האימייל או הסיסמה שגויים'
            : 'משהו השתבש, נסו שוב',
      );
      setBusy(false);
    }
  }

  const field =
    'w-full rounded-full border-2 border-lilac-line bg-mist px-5 py-3 text-lg outline-none transition focus:border-violet focus:bg-white';

  return (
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
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <Blobs />
      <div className="animate-rise-in w-full max-w-md rounded-[48px] bg-white p-10 shadow-[0_20px_60px_rgba(75,50,184,0.15)]">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Logo />
          <p className="text-ink-soft">כניסה ללוח הבקרה של המנחה</p>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
