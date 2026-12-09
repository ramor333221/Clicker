import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { LoginSchema, type Login } from '@klikerim/contracts';
import type { Response } from 'express';
import { ZodPipe } from '../common/zod.pipe';
import { PrismaService } from '../prisma/prisma.service';
import { HostAuthGuard } from './auth.guard';
import { CurrentHost } from './current-host.decorator';
import { verifyPassword } from './password';
import { SESSION_COOKIE, SessionService, type HostSession } from './session.service';

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
  ) {}

  /** 5 attempts per minute per client address. */
  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(
    @Body(new ZodPipe(LoginSchema)) body: Login,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ email: string }> {
    const host = await this.prisma.host.findUnique({ where: { email: body.email } });
    const ok = await verifyPassword(host?.passwordHash ?? null, body.password);
    if (!host || !ok) throw new UnauthorizedException('Wrong email or password');

    await this.prisma.domainEvent.create({
      data: { type: 'HOST_LOGGED_IN', payload: { hostId: host.id } },
    });
    res.cookie(
      SESSION_COOKIE,
      await this.sessions.issue(host.id, host.email),
      this.sessions.cookieOptions(),
    );
    return { email: host.email };
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    const { maxAge: _maxAge, ...opts } = this.sessions.cookieOptions();
    res.clearCookie(SESSION_COOKIE, opts);
  }

  @Get('me')
  @UseGuards(HostAuthGuard)
  me(@CurrentHost() host: HostSession): { email: string } {
    return { email: host.email };
  }
}
