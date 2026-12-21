import { Controller, ForbiddenException, Get, Headers, Inject } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { RetentionService } from './retention.service';

const digest = (s: string) => createHash('sha256').update(s).digest();

/** Vercel's daily cron calls this with the CRON_SECRET; anyone else is refused. */
@Controller('internal')
export class RetentionController {
  constructor(
    private readonly retention: RetentionService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get('cleanup')
  async cleanup(@Headers('authorization') auth: string | undefined) {
    const secret = this.env.CRON_SECRET;
    if (!secret || !auth || !timingSafeEqual(digest(auth), digest(`Bearer ${secret}`))) {
      throw new ForbiddenException();
    }
    return { deletedGames: await this.retention.purge() };
  }
}
