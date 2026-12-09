import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { SESSION_COOKIE, SessionService, type HostSession } from './session.service';

export interface AuthedRequest extends Request {
  hostSession?: HostSession;
}

/** Lets a request through only with a valid session cookie; renews the cookie when it is old. */
@Injectable()
export class HostAuthGuard implements CanActivate {
  constructor(private readonly sessions: SessionService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const http = ctx.switchToHttp();
    const req = http.getRequest<AuthedRequest>();
    const cookies = req.cookies as Record<string, string> | undefined;
    const session = await this.sessions.verify(cookies?.[SESSION_COOKIE]);
    if (!session) throw new UnauthorizedException();
    req.hostSession = session;

    if (this.sessions.shouldRenew(session)) {
      const res = http.getResponse<Response>();
      const token = await this.sessions.issue(session.hostId, session.email);
      res.cookie(SESSION_COOKIE, token, this.sessions.cookieOptions());
    }
    return true;
  }
}
