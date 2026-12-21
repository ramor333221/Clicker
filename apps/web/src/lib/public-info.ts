'use client';

import { useEffect, useState } from 'react';

export interface PublicInfo {
  googleLogin?: boolean;
  dialNumber: string | null;
  contact: { name: string | null; email: string; phone: string | null } | null;
}

let cached: Promise<PublicInfo> | null = null;

/** The dial-in number and the admin's contact, from the API (no login needed). */
export function usePublicInfo(): PublicInfo | null {
  const [info, setInfo] = useState<PublicInfo | null>(null);
  useEffect(() => {
    cached ??= fetch('/api/public/info', { cache: 'no-store' }).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.json() as Promise<PublicInfo>;
    });
    cached.then(setInfo, () => {
      cached = null;
    });
  }, []);
  return info;
}

/** The number to show: the API's, else one baked in at build time, else null (hidden). */
export function useDialNumber(): string | null {
  const info = usePublicInfo();
  return info?.dialNumber ?? process.env.NEXT_PUBLIC_DIAL_NUMBER ?? null;
}

/** 0548417303 -> 054-841-7303; anything else as typed. */
export function formatPhoneNumber(p: string): string {
  const d = p.replace(/\D/g, '');
  if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  if (d.length === 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
  return p;
}
