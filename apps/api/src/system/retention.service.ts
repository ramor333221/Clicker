import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import type { Prisma } from '@prisma/client';
import { trialsKeptSince } from '../game/trial';
import { PrismaService } from '../prisma/prisma.service';
import { SystemService } from './system.service';

/** Ended games are kept this many days, then deleted with everything in them. */
export const KEEP_GAMES_DAYS = 30;
const DAY_MS = 86_400_000;
const BATCH = 100;
const EVERY_MS = 6 * 3_600_000;

/**
 * Deletes games 30 days after they ended (trials after a day), with their answers, scores, calls and audit log.
 * Quizzes and the callers' list stay. On Vercel a daily cron calls it (see retention.controller);
 * a long-running server does it on a timer.
 */
@Injectable()
export class RetentionService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger(RetentionService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly system: SystemService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.RUNTIME !== 'server' || this.env.NODE_ENV !== 'production') return;
    this.timer = setInterval(() => {
      this.purge().catch((e: unknown) => this.log.error(`Cleanup failed: ${String(e)}`));
    }, EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Nothing is deleted while safe mode is on. Returns how many games were deleted. */
  async purge(now: Date = new Date()): Promise<number> {
    if (await this.system.safeMode()) return 0;
    const old: Prisma.GameSessionWhereInput = {
      OR: [
        { status: 'ENDED', endedAt: { lt: new Date(now.getTime() - KEEP_GAMES_DAYS * DAY_MS) } },
        { trialUntil: { lte: trialsKeptSince(now) } },
      ],
    };
    let deleted = 0;
    for (;;) {
      const games = await this.prisma.gameSession.findMany({
        where: old,
        select: { id: true },
        take: BATCH,
      });
      if (games.length === 0) break;
      const ids = games.map((g) => g.id);
      // Calls are only unlinked by the database when a game goes, so they are deleted here.
      const [, gone] = await this.prisma.$transaction([
        this.prisma.callState.deleteMany({ where: { sessionId: { in: ids } } }),
        this.prisma.gameSession.deleteMany({ where: { id: { in: ids }, ...old } }),
      ]);
      deleted += gone.count;
      if (gone.count === 0) break;
    }
    if (deleted > 0) {
      await this.prisma.domainEvent.create({
        data: { type: 'OLD_GAMES_DELETED', payload: { games: deleted, keptDays: KEEP_GAMES_DAYS } },
      });
      this.log.log(
        `Deleted ${deleted} games past their time (${KEEP_GAMES_DAYS} days, trials a day)`,
      );
    }
    return deleted;
  }
}
