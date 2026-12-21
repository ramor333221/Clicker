import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GoogleIdentity, GoogleService } from '../src/auth/google.service';
import { startStack, type Stack } from './stack';

let s: Stack;
let google: GoogleService;

beforeAll(async () => {
  s = await startStack({ GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret' });
  google = s.app.get((await import('../src/auth/google.service')).GoogleService);
}, 180_000);
afterAll(() => s?.stop());

const cookies = (res: Response) => res.headers.getSetCookie();
const callback = () =>
  fetch(`${s.baseUrl}/api/auth/google/callback?state=a&code=b`, { redirect: 'manual' });

/** Comes back from Google as this person. */
async function back(who: Partial<GoogleIdentity>) {
  vi.spyOn(google, 'finish').mockResolvedValueOnce({
    googleId: 'g',
    email: 'x@gmail.com',
    name: null,
    ...who,
  });
  const res = await callback();
  return {
    to: res.headers.get('location'),
    session: cookies(res)
      .find((c) => c.startsWith('klk_session='))
      ?.split(';')[0],
  };
}
const LOGIN = 'http://localhost:3000/login?google=';

describe('login with Google', () => {
  it('leaves for Google with a short-lived cookie that comes back', async () => {
    const res = await fetch(`${s.baseUrl}/api/auth/google`, { redirect: 'manual' });
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toMatch(/^https:\/\/accounts\.google\.com\//);
    const c = cookies(res).find((x) => x.startsWith('klk_google='));
    expect(c).toMatch(/HttpOnly/i);
    expect(c).toMatch(/SameSite=Lax/i);
    expect(c).toMatch(/Max-Age=600/);
    const info = await (await fetch(`${s.baseUrl}/api/public/info`)).json();
    expect(info).toMatchObject({ googleLogin: true });
  });

  it('a forged return logs nobody in', async () => {
    const res = await callback();
    expect(res.headers.get('location')).toBe(`${LOGIN}failed`);
    expect(cookies(res).some((c) => c.startsWith('klk_session='))).toBe(false);
  });

  it('a new person waits for the admin, then gets in', async () => {
    const who = { googleId: 'new', email: 'new@gmail.com', name: 'New' };
    expect(await back(who)).toEqual({ to: `${LOGIN}new`, session: undefined });
    expect(await back(who)).toEqual({ to: `${LOGIN}pending`, session: undefined });
    await s.prisma.host.update({ where: { email: who.email }, data: { status: 'ACTIVE' } });
    const r = await back(who);
    expect(r.to).toBe(`${LOGIN}ok`);
    const me = await fetch(`${s.baseUrl}/api/auth/me`, {
      headers: { cookie: r.session ?? '' },
    });
    expect(await me.json()).toEqual({ email: who.email, name: 'New', isAdmin: false });
  });

  it('links an existing account by its email and keeps its password, name and role', async () => {
    await s.prisma.host.create({
      data: { email: 'old@gmail.com', name: 'Old', passwordHash: 'h', role: 'ADMIN' },
    });
    const r = await back({ googleId: 'old', email: 'old@gmail.com', name: 'Other' });
    expect(r.to).toBe(`${LOGIN}ok`);
    const h = await s.prisma.host.findUniqueOrThrow({ where: { email: 'old@gmail.com' } });
    expect(h).toMatchObject({ googleId: 'old', passwordHash: 'h', name: 'Old', role: 'ADMIN' });
    // Another Google account with the same address is someone else.
    expect((await back({ googleId: 'thief', email: 'old@gmail.com' })).to).toBe(`${LOGIN}failed`);
  });

  it('drops an unconfirmed password when the real owner of a waiting email arrives', async () => {
    await s.prisma.host.create({
      data: { email: 'wait@gmail.com', passwordHash: 'stranger', status: 'PENDING' },
    });
    expect((await back({ googleId: 'w', email: 'wait@gmail.com' })).to).toBe(`${LOGIN}pending`);
    const h = await s.prisma.host.findUniqueOrThrow({ where: { email: 'wait@gmail.com' } });
    expect(h.passwordHash).toBeNull();
  });

  it('keeps a blocked account out', async () => {
    await s.prisma.host.create({
      data: { email: 'b@gmail.com', googleId: 'b', status: 'BLOCKED' },
    });
    const r = await back({ googleId: 'b', email: 'b@gmail.com' });
    expect(r).toEqual({ to: `${LOGIN}blocked`, session: undefined });
  });
});
