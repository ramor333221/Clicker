import Link from 'next/link';
import type { ReactNode } from 'react';
import { Blobs } from '@/components/Blobs';
import { BackToMain } from '@/components/BackToMain';
import { Logo } from '@/components/Logo';
import { OwnerFooter } from '@/components/OwnerFooter';
import { EMAIL, PHONE } from '@/lib/business';

const link =
  'inline-flex min-h-11 max-w-full items-center text-violet underline underline-offset-4 [overflow-wrap:anywhere]';

/** The frame of the privacy policy and the terms of use: open to everyone, without logging in. */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col gap-6 px-4 py-6 sm:px-6">
      <Blobs />
      <header className="mx-auto flex w-full max-w-3xl flex-wrap items-center justify-between gap-3">
        <Link href="/about" aria-label="Clicker, לדף האודות" className="inline-block">
          <Logo />
        </Link>
        <BackToMain />
      </header>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-7 rounded-[36px] bg-white p-6 text-lg leading-relaxed shadow-[0_10px_40px_rgba(75,50,184,0.10)] sm:p-10"
      >
        <div className="flex flex-col gap-3">
          <h1 className="font-display text-4xl">{title}</h1>
          <p className="text-base text-ink-soft">
            עודכן לאחרונה: <bdi>{updated}</bdi>
          </p>
        </div>
        {children}
      </main>
      <OwnerFooter />
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-2xl">{title}</h2>
      {children}
    </section>
  );
}

export function LegalList({ children }: { children: ReactNode }) {
  return <ul className="flex list-disc flex-col gap-1.5 ps-6">{children}</ul>;
}

export function MailLink() {
  return (
    <a href={`mailto:${EMAIL}`} className={link}>
      <bdi>{EMAIL}</bdi>
    </a>
  );
}

export function PhoneLink() {
  return (
    <a href={`tel:${PHONE.replace(/\D/g, '')}`} className={link}>
      <bdi dir="ltr">{PHONE}</bdi>
    </a>
  );
}
