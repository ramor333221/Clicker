import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env';
import { SessionService } from './session.service';

const env = (over: Partial<Env> = {}) =>
  ({ JWT_SECRET: 'k'.repeat(32), NODE_ENV: 'test', ...over }) as Env;

describe('SessionService', () => {
  it('round-trips a session', async () => {
    const s = new SessionService(env());
    const v = await s.verify(await s.issue('host-1', 'h@example.com'));
    expect(v).toMatchObject({ hostId: 'host-1', email: 'h@example.com' });
  });

  it('rejects a token signed with another secret', async () => {
    const other = new SessionService(env({ JWT_SECRET: 'z'.repeat(32) }));
    const s = new SessionService(env());
    expect(await s.verify(await other.issue('host-1', 'h@example.com'))).toBeNull();
  });

  it('rejects garbage and missing tokens', async () => {
    const s = new SessionService(env());
    expect(await s.verify('not-a-jwt')).toBeNull();
    expect(await s.verify(undefined)).toBeNull();
  });

  it('renews only in the second half of the session', async () => {
    const s = new SessionService(env());
    const v = (await s.verify(await s.issue('h', 'h@example.com')))!;
    expect(s.shouldRenew(v)).toBe(false);
    expect(s.shouldRenew(v, new Date((v.exp - 60) * 1000))).toBe(true);
  });

  it('marks the cookie Secure only in production', () => {
    expect(new SessionService(env()).cookieOptions()).toMatchObject({
      httpOnly: true,
      sameSite: 'strict',
      secure: false,
    });
    expect(new SessionService(env({ NODE_ENV: 'production' })).cookieOptions().secure).toBe(true);
  });
});
