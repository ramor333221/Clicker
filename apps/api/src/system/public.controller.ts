import { Controller, Get, Header, Inject } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';

const CACHE_MS = 60_000;

export interface PublicInfo {
  /** Whether "log in with Google" is set up. */
  googleLogin: boolean;
  /** The number callers dial; null when not configured. */
  dialNumber: string | null;
  /** Whom to ask for an account or a game approval: the admin. */
  contact: { name: string | null; email: string; phone: string | null } | null;
}

/** What any page may show without logging in: the dial-in number and the admin's contact. */
@Controller('api/public')
export class PublicController {
  private cached: { info: PublicInfo; at: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Get('info')
  @Header('Cache-Control', 'public, max-age=60')
  async info(): Promise<PublicInfo> {
    const now = Date.now();
    if (this.cached && now - this.cached.at < CACHE_MS) return this.cached.info;
    const admin = await this.prisma.host.findFirst({
      where: { role: 'ADMIN', status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
      select: { name: true, email: true, phone: true },
    });
    const googleLogin = Boolean(this.env.GOOGLE_CLIENT_ID && this.env.GOOGLE_CLIENT_SECRET);
    const info: PublicInfo = {
      googleLogin,
      dialNumber: this.env.DIAL_NUMBER ?? null,
      contact: admin,
    };
    this.cached = { info, at: now };
    return info;
  }
}
