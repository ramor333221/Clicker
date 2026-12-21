import type { ReactNode } from 'react';
import { ActiveGameBar } from '@/components/ActiveGameBar';
import { Blobs } from '@/components/Blobs';
import { HostFooter, HostMain, HostShell } from '@/components/HostMain';
import { Nav } from '@/components/Nav';
import { SafeModeBanner } from '@/components/SafeMode';

export default function HostLayout({ children }: { children: ReactNode }) {
  return (
    <HostShell>
      <Blobs />
      <Nav />
      <SafeModeBanner />
      <ActiveGameBar />
      <HostMain>{children}</HostMain>
      <HostFooter />
    </HostShell>
  );
}
