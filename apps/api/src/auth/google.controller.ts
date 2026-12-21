import {
  Controller,
  Get,
  Inject,
  Logger,
  NotFoundException,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Host } from '@prisma/client';
import type { CookieOptions, Request, Response } from 'express';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { MailerService } from '../notify/mailer.service';
import { PrismaService } from '../prisma/prisma.service';
import { FLOW_COOKIE, FLOW_TTL_SEC, GoogleService, type GoogleIdentity } from './google.service';
import { SESSION_COOKIE, SessionService } from './session.service';

/** What the login page is told: /login?google=<this>. */
type Outcome = 'ok' | 'new' | 'pending' | 'blocked' | 'cancelled' | 'failed';

const PATH = '/api/auth/google';

/**
 * Logging in with Google. An existing account is found by its Google id or by its email; anyone
 * else becomes a request to join that waits for the admin, exactly like the sign-up form.
 */
@Controller('api/auth/google')
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 20, ttl: 60_000 } })
export class GoogleController {
  private readonly log = new Logger(GoogleController.name);

  constructor(
    private readonly google: GoogleService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly mailer: MailerService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get()
  async start(@Res() res: Response): Promise<void> {
    if (!this.google.enabled) throw new NotFoundException();
    const { url, cookie } = await this.google.begin();
    res.cookie(FLOW_COOKIE, cookie, { ...this.flowCookie(), maxAge: FLOW_TTL_SEC * 1000 });
    res.setHeader('Cache-Control', 'no-store');
    res.redirect(302, url);
  }

  @Get('callback')
  async callback(
    @Req() req: Request,
    @Res() res: Response,
    @Query('state') state?: unknown,
    @Query('code') code?: unknown,
    @Query('error') error?: unknown,
  ): Promise<void> {
    if (!this.google.enabled) throw new NotFoundException();
    res.clearCookie(FLOW_COOKIE, this.flowCookie());
    res.setHeader('Cache-Control', 'no-store');
    let outcome: Outcome;
    if (error === 'access_denied') {
      outcome = 'cancelled';
    } else {
      try {
        const text = (v: unknown) => (typeof v === 'string' ? v : undefined);
        const cookies = req.cookies as Record<string, string> | undefined;
        const who = await this.google.finish(cookies?.[FLOW_COOKIE], text(state), text(code));
        outcome = await this.enter(who, res);
      } catch (e) {
        this.log.warn(`Google login failed: ${e instanceof Error ? e.message : 'unknown'}`);
        outcome = 'failed';
      }
    }
    // Through /login, not straight in: the session cookie is SameSite=strict, so the browser does
    // not send it on a page it reached from Google.
    res.redirect(302, `${this.env.WEB_ORIGIN}/login?google=${outcome}`);
  }

  private async enter(who: GoogleIdentity, res: Response): Promise<Outcome> {
    let host = await this.prisma.host.findUnique({ where: { googleId: who.googleId } });
    if (!host) {
      const byEmail = await this.prisma.host.findUnique({ where: { email: who.email } });
      // The email already belongs to another Google account: not the same person.
      if (byEmail?.googleId) throw new Error('email is linked to another Google account');
      host = byEmail ? await this.link(byEmail, who) : null;
    }
    if (!host) {
      await this.join(who);
      return 'new';
    }
    if (host.status === 'PENDING') return 'pending';
    if (host.status === 'BLOCKED') return 'blocked';

    await this.prisma.domainEvent.create({
      data: { type: 'HOST_LOGGED_IN', payload: { hostId: host.id, via: 'google' } },
    });
    res.cookie(
      SESSION_COOKIE,
      await this.sessions.issue(host.id, host.email),
      this.sessions.cookieOptions(),
    );
    return 'ok';
  }

  /**
   * Google confirmed the email, the sign-up form did not. On an account still waiting for approval
   * the password may be a stranger's who typed this email, so it is dropped.
   */
  private async link(host: Host, who: GoogleIdentity): Promise<Host> {
    const [linked] = await this.prisma.$transaction([
      this.prisma.host.update({
        where: { id: host.id },
        data: {
          googleId: who.googleId,
          ...(host.name ? {} : { name: who.name }),
          ...(host.status === 'PENDING' ? { passwordHash: null } : {}),
        },
      }),
      this.prisma.domainEvent.create({
        data: { type: 'HOST_GOOGLE_LINKED', payload: { hostId: host.id } },
      }),
    ]);
    return linked;
  }

  private async join(who: GoogleIdentity): Promise<void> {
    const host = await this.prisma.host.create({
      data: { email: who.email, name: who.name, googleId: who.googleId, status: 'PENDING' },
    });
    await this.prisma.domainEvent.create({
      data: { type: 'HOST_SIGNED_UP', payload: { hostId: host.id, via: 'google' } },
    });
    const shown = who.name ?? who.email;
    await this.mailer.notifyAdmin(`Clicker: בקשת הצטרפות מ-${shown}`, [
      `${shown} (${who.email}) נרשם/ה עם גוגל וממתין/ה לאישורך.`,
    ]);
  }

  /** Lax, so the browser sends it when Google sends the person back. */
  private flowCookie(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: PATH,
    };
  }
}
