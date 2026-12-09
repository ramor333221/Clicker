import type { ReactNode } from 'react';
import { Blobs } from '@/components/Blobs';
import { Nav } from '@/components/Nav';
import { SafeModeBanner } from '@/components/SafeMode';

export default function HostLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Blobs />
      <Nav />
      <SafeModeBanner />
      <main className="mx-auto max-w-6xl px-6 pt-8 pb-20">{children}</main>
    </>
  );
}
