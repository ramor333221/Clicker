'use client';

import Link from 'next/link';
import { formatPhoneNumber, usePublicInfo } from '@/lib/public-info';
import { useScreenText } from '@/lib/screen-text';
import { PhoneIcon } from './Icons';

/** On every screen: the app's name and the owner's email and phone. */
export function OwnerFooter({
  dark = false,
  className = '',
}: {
  dark?: boolean;
  className?: string;
}) {
  const c = usePublicInfo()?.contact;
  const t = useScreenText();
  const tone = dark ? 'text-lilac-soft/80' : 'text-ink-soft';
  const link = dark
    ? 'text-white/90 hover:text-sun'
    : 'inline-flex min-h-11 items-center text-violet hover:underline';
  return (
    <footer
      className={`flex flex-wrap items-center justify-center gap-x-3 px-4 text-sm ${tone} ${className}`}
    >
      <span className="font-display" dir="ltr">
        Clicker
      </span>
      {c && (
        <>
          <span aria-hidden="true">·</span>
          <span>{t.contact}</span>
          <a href={`mailto:${c.email}`} className={link} dir="ltr">
            {c.email}
          </a>
          {c.phone && (
            <a
              href={`tel:${c.phone.replace(/\D/g, '')}`}
              className={`inline-flex items-center gap-1 ${link}`}
              dir="ltr"
            >
              <PhoneIcon />
              {formatPhoneNumber(c.phone)}
            </a>
          )}
        </>
      )}
      {/* Not on the projector; the accessibility statement is in its menu there. */}
      {!dark && (
        <>
          <Link href="/accessibility" className={link}>
            הצהרת נגישות
          </Link>
          <Link href="/privacy" className={link}>
            מדיניות פרטיות
          </Link>
          <Link href="/terms" className={link}>
            תנאי שימוש
          </Link>
        </>
      )}
    </footer>
  );
}
