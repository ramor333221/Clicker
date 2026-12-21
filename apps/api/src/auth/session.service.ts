import { Inject, Injectable } from '@nestjs/common';
import type { CookieOptions } from 'express';
import { jwtVerify, SignJWT } from 'jose';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

export const SESSION_COOKIE = 'klk_session';
const ISSUER = 'klikerim';
/** A session lasts 4 hours and is renewed while the host is active. */
export const SESSION_TTL_SEC = 4 * 60 * 60;
const RENEW_BELOW_SEC = 2 * 60 * 60;

export interface HostSession {
  hostId: string;
  email: string;
  /** Expiry, seconds since epoch. */
  exp: number;
  /** Issued at, seconds since epoch. */
  iat: number;
}

@Injectable()
export class SessionService {
  private readonly key: Uint8Array;
  private readonly secure: boolean;

  constructor(@Inject(ENV) env: Env) {
    this.key = new TextEncoder().encode(env.JWT_SECRET);
    this.secure = env.NODE_ENV === 'production';
  }

  async issue(hostId: string, email: string): Promise<string> {
    return new SignJWT({ email })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(hostId)
      .setIssuer(ISSUER)
      .setIssuedAt()
      .setExpirationTime(`${SESSION_TTL_SEC}s`)
      .sign(this.key);
  }

  async verify(token: string | undefined): Promise<HostSession | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.key, {
        issuer: ISSUER,
        algorithms: ['HS256'],
      });
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.email !== 'string' ||
        !payload.exp ||
        !payload.iat
      ) {
        return null;
      }
      return { hostId: payload.sub, email: payload.email, exp: payload.exp, iat: payload.iat };
    } catch {
      return null;
    }
  }

  /** False for a login from before the account's logins were cancelled. */
  stillCounts(s: HostSession, validFrom: Date | null): boolean {
    return !validFrom || s.iat * 1000 >= validFrom.getTime();
  }

  shouldRenew(s: HostSession, now: Date = new Date()): boolean {
    return s.exp - now.getTime() / 1000 < RENEW_BELOW_SEC;
  }

  /** httpOnly (no script access), Secure in production, SameSite=strict (no cross-site sends). */
  cookieOptions(): CookieOptions {
    return {
      httpOnly: true,
      secure: this.secure,
      sameSite: 'strict',
      path: '/',
      maxAge: SESSION_TTL_SEC * 1000,
    };
  }
}
