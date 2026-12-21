import {
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Post,
  Put,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import {
  LoginSchema,
  SignupSchema,
  UserNameSchema,
  type Login,
  type Signup,
  type UserName,
} from '@klikerim/contracts';
import { Prisma, type Host } from '@prisma/client';
import type { Response } from 'express';
import { ZodPipe } from '../common/zod.pipe';
import { MailerService } from '../notify/mailer.service';
import { PrismaService } from '../prisma/prisma.service';
import type { Actor } from './actor';
import { HostAuthGuard } from './auth.guard';
import { CurrentHost } from './current-host.decorator';
import { hashPassword, verifyPassword } from './password';
import { SESSION_COOKIE, SessionService } from './session.service';

export interface Me {
  email: string;
  name: string | null;
  isAdmin: boolean;
}

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly mailer: MailerService,
  ) {}

  /** 5 attempts per minute per client address. */
  @Post('login')
  @HttpCode(200)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async login(
    @Body(new ZodPipe(LoginSchema)) body: Login,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Me> {
    const host = await this.prisma.host.findUnique({ where: { email: body.email } });
    const ok = await verifyPassword(host?.passwordHash ?? null, body.password);
    if (!host || !ok) throw new UnauthorizedException('Wrong email or password');
    // Only after the password matched, so the reply does not reveal who has an account.
    if (host.status === 'PENDING') {
      throw new ForbiddenException({ code: 'PENDING', message: 'Waiting for the admin' });
    }
    if (host.status === 'BLOCKED') {
      throw new ForbiddenException({ code: 'BLOCKED', message: 'This account is blocked' });
    }

    await this.prisma.domainEvent.create({
      data: { type: 'HOST_LOGGED_IN', payload: { hostId: host.id } },
    });
    res.cookie(
      SESSION_COOKIE,
      await this.sessions.issue(host.id, host.email),
      this.sessions.cookieOptions(),
    );
    return { email: host.email, name: host.name, isAdmin: host.role === 'ADMIN' };
  }

  /** Anyone may open an account and is logged in at once; each game needs the admin. 3 per minute. */
  @Post('signup')
  @HttpCode(201)
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  async signup(
    @Body(new ZodPipe(SignupSchema)) body: Signup,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Me> {
    let host: Host;
    try {
      host = await this.prisma.host.create({
        data: {
          email: body.email,
          name: body.name,
          passwordHash: await hashPassword(body.password),
          status: 'ACTIVE',
        },
      });
      await this.prisma.domainEvent.create({
        data: { type: 'HOST_SIGNED_UP', payload: { hostId: host.id } },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({ code: 'EMAIL_TAKEN', message: 'Email already registered' });
      }
      throw e;
    }
    await this.mailer.notifyAdmin(`Clicker: הרשמה חדשה של ${body.name}`, [
      `${body.name} (${body.email}) נרשם/ה למערכת.`,
    ]);
    res.cookie(
      SESSION_COOKIE,
      await this.sessions.issue(host.id, host.email),
      this.sessions.cookieOptions(),
    );
    return { email: host.email, name: host.name, isAdmin: false };
  }

  @Post('logout')
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    const { maxAge: _maxAge, ...opts } = this.sessions.cookieOptions();
    res.clearCookie(SESSION_COOKIE, opts);
  }

  @Get('me')
  @UseGuards(HostAuthGuard)
  me(@CurrentHost() host: Actor): Me {
    return { email: host.email, name: host.name, isAdmin: host.isAdmin };
  }

  /** Each person sets the name shown instead of their email. */
  @Put('me/name')
  @UseGuards(HostAuthGuard)
  async rename(
    @CurrentHost() host: Actor,
    @Body(new ZodPipe(UserNameSchema)) body: UserName,
  ): Promise<Me> {
    await this.prisma.host.update({ where: { id: host.hostId }, data: { name: body.name } });
    return { email: host.email, name: body.name, isAdmin: host.isAdmin };
  }
}
