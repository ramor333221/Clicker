'use client';

import { formatPhoneNumber, usePublicInfo } from '@/lib/public-info';

/** Whom to ask about accessibility: the same phone and email the footer shows. */
export function StatementContact() {
  const c = usePublicInfo()?.contact;
  if (!c) return <p className="text-ink-soft">פרטי הקשר נטענים…</p>;
  const link = 'inline-flex min-h-11 items-center text-violet underline underline-offset-4';
  return (
    <ul className="flex flex-col">
      {c.phone && (
        <li>
          טלפון:{' '}
          <a href={`tel:${c.phone.replace(/\D/g, '')}`} className={link} dir="ltr">
            {formatPhoneNumber(c.phone)}
          </a>
        </li>
      )}
      <li>
        מייל:{' '}
        <a href={`mailto:${c.email}`} className={`${link} break-all`} dir="ltr">
          {c.email}
        </a>
      </li>
    </ul>
  );
}
