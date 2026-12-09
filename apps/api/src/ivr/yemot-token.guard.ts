import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

/** Only Yemot knows the token in the extension link. A wrong or missing token gets 403. */
@Injectable()
export class YemotTokenGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(@Inject(ENV) env: Env) {
    this.expected = digest(env.YEMOT_TOKEN);
  }

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    const raw = req.query.token ?? (req.body as Record<string, unknown> | undefined)?.token;
    const token = typeof raw === 'string' ? raw : '';
    // Compare fixed-length digests in constant time so the token cannot be guessed byte by byte.
    if (!token || !timingSafeEqual(digest(token), this.expected)) {
      throw new ForbiddenException();
    }
    return true;
  }
}

function digest(s: string): Buffer {
  return createHash('sha256').update(s).digest();
}
