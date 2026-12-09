import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const CACHE_MS = 2_000;

/**
 * System-wide switches. Safe mode is read on every phone step and dashboard change, so it is
 * cached for two seconds: switching it takes effect within that time everywhere.
 */
@Injectable()
export class SystemService {
  private cached: { safeMode: boolean; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async safeMode(): Promise<boolean> {
    const now = Date.now();
    if (this.cached && now - this.cached.at < CACHE_MS) return this.cached.safeMode;
    const row = await this.prisma.systemSettings.findUnique({ where: { id: 1 } });
    const safeMode = row?.safeMode ?? false;
    this.cached = { safeMode, at: now };
    return safeMode;
  }

  async setSafeMode(on: boolean, by: { hostId?: string; source: string }): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.systemSettings.upsert({
        where: { id: 1 },
        update: { safeMode: on },
        create: { id: 1, safeMode: on },
      }),
      this.prisma.domainEvent.create({
        data: { type: on ? 'SAFE_MODE_ON' : 'SAFE_MODE_OFF', payload: by },
      }),
    ]);
    this.cached = { safeMode: on, at: Date.now() };
  }
}
