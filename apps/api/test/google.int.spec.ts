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

  it('a new person gets an account and is in at once', async () => {
    const r = await back({ googleId: 'new', email: 'new@gmail.com', name: 'New' });
    expect(r.to).toBe(`${LOGIN}ok`);
    const me = await fetch(`${s.baseUrl}/api/auth/me`, { headers: { cookie: r.session ?? '' } });
    expect(await me.json()).toEqual({ email: 'new@gmail.com', name: 'New', isAdmin: false });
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

  it('a stranger who signed up with the email first is out once its real owner arrives', async () => {
    const res = await fetch(`${s.baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Eve', email: 'v@gmail.com', password: 'eve-password-1' }),
    });
    const stranger = cookies(res)[0]?.split(';')[0] ?? '';
    const me = (cookie: string) =>
      fetch(`${s.baseUrl}/api/auth/me`, { headers: { cookie } }).then((r) => r.status);
    expect(await me(stranger)).toBe(200);
    await new Promise((r) => setTimeout(r, 1_100));
    const owner = await back({ googleId: 'v', email: 'v@gmail.com' });
    expect(owner.to).toBe(`${LOGIN}ok`);
    expect(await me(owner.session ?? '')).toBe(200);
    expect(await me(stranger)).toBe(401);
    const h = await s.prisma.host.findUniqueOrThrow({ where: { email: 'v@gmail.com' } });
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
