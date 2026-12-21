import type { ReactNode } from 'react';
import { ActiveGameBar } from '@/components/ActiveGameBar';
import { Blobs } from '@/components/Blobs';
import { HostMain, HostShell } from '@/components/HostMain';
import { Nav } from '@/components/Nav';
import { OwnerFooter } from '@/components/OwnerFooter';
import { SafeModeBanner } from '@/components/SafeMode';

export default function HostLayout({ children }: { children: ReactNode }) {
  return (
    <HostShell>
      <Blobs />
      <Nav />
      <SafeModeBanner />
      <ActiveGameBar />
      <HostMain>{children}</HostMain>
      <OwnerFooter className="pb-4" />
    </HostShell>
  );
}
