import { ServiceUnavailableException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service';
import { HealthController } from './health.controller';

function controllerWith(queryRaw: () => Promise<unknown>): HealthController {
  return new HealthController({ $queryRaw: vi.fn(queryRaw) } as unknown as PrismaService);
}

describe('HealthController', () => {
  it('reports liveness without the database', () => {
    const c = controllerWith(() => Promise.reject(new Error('down')));
    expect(c.health()).toEqual({ status: 'ok' });
  });

  it('is ready when the database answers', async () => {
    const c = controllerWith(() => Promise.resolve([{ '?column?': 1 }]));
    await expect(c.ready()).resolves.toEqual({ status: 'ready' });
  });

  it('returns 503 when the database is unreachable', async () => {
    const c = controllerWith(() => Promise.reject(new Error('ECONNREFUSED')));
    await expect(c.ready()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
