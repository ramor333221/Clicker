'use client';

import { formatPhoneNumber, usePublicInfo } from '@/lib/public-info';

/** "For approval and questions: name · email · phone", from the admin's account. */
export function ContactLine({ className = '' }: { className?: string }) {
  const c = usePublicInfo()?.contact;
  if (!c) return null;
  return (
    <p className={`text-center text-sm text-ink-soft ${className}`}>
      לאישור ולשאלות: {c.name && <span className="font-medium text-ink">{c.name} · </span>}
      <a href={`mailto:${c.email}`} className="text-violet hover:underline" dir="ltr">
        {c.email}
      </a>
      {c.phone && (
        <>
          {' · '}
          <a
            href={`tel:${c.phone.replace(/\D/g, '')}`}
            className="text-violet hover:underline"
            dir="ltr"
          >
            {formatPhoneNumber(c.phone)}
          </a>
        </>
      )}
    </p>
  );
}
