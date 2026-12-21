import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import type { Actor } from './actor';
import { SESSION_COOKIE, SessionService } from './session.service';

export interface AuthedRequest extends Request {
  hostSession?: Actor;
}

/**
 * Lets a request through only with a valid session cookie of an active account; renews the cookie
 * when it is old. The account is read on every request, so blocking someone takes effect at once.
 */
@Injectable()
export class HostAuthGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const http = ctx.switchToHttp();
    const req = http.getRequest<AuthedRequest>();
    const cookies = req.cookies as Record<string, string> | undefined;
    const session = await this.sessions.verify(cookies?.[SESSION_COOKIE]);
    if (!session) throw new UnauthorizedException();
    const host = await this.prisma.host.findUnique({
      where: { id: session.hostId },
      select: { email: true, name: true, role: true, status: true, sessionsValidFrom: true },
    });
    if (!host || !this.sessions.stillCounts(session, host.sessionsValidFrom)) {
      throw new UnauthorizedException();
    }
    // Says why, so the site shows "no access" and not a plain login page.
    if (host.status === 'BLOCKED') {
      throw new UnauthorizedException({ code: 'BLOCKED', message: 'This account is blocked' });
    }
    if (host.status !== 'ACTIVE') throw new UnauthorizedException();
    req.hostSession = {
      ...session,
      email: host.email,
      name: host.name,
      isAdmin: host.role === 'ADMIN',
    };

    if (this.sessions.shouldRenew(session)) {
      const res = http.getResponse<Response>();
      const token = await this.sessions.issue(session.hostId, host.email);
      res.cookie(SESSION_COOKIE, token, this.sessions.cookieOptions());
    }
    return true;
  }
}

/** Only the admin. Use after HostAuthGuard. */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const actor = ctx.switchToHttp().getRequest<AuthedRequest>().hostSession;
    if (!actor?.isAdmin)
      throw new ForbiddenException({ code: 'ADMIN_ONLY', message: 'Admin only' });
    return true;
  }
}
