import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { startStack, type Stack } from './stack';

let s: Stack;
const EMAIL = 'host@example.com';
const PASSWORD = 'a-long-test-password';

beforeAll(async () => {
  s = await startStack();
  await s.prisma.host.create({
    data: { email: EMAIL, passwordHash: await hashPassword(PASSWORD) },
  });
});
afterAll(() => s?.stop());

function login(email: string, password: string, ip = '10.0.0.1') {
  return fetch(`${s.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ email, password }),
  });
}

function sessionCookie(res: Response): string {
  const c = res.headers.getSetCookie().find((h) => h.startsWith('klk_session='));
  if (!c) throw new Error('no session cookie');
  return c;
}

describe('host login', () => {
  it('rejects a wrong password and an unknown email the same way', async () => {
    const a = await login(EMAIL, 'wrong-password', '10.0.1.1');
    const b = await login('nobody@example.com', PASSWORD, '10.0.1.2');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(await a.text()).toBe(await b.text());
  });

  it('sets an httpOnly, SameSite=strict session cookie on success', async () => {
    const res = await login(EMAIL.toUpperCase(), PASSWORD, '10.0.2.1');
    expect(res.status).toBe(200);
    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Max-Age=14400/);
  });

  it('serves /me with the cookie and refuses it without', async () => {
    const cookie = sessionCookie(await login(EMAIL, PASSWORD, '10.0.3.1')).split(';')[0]!;
    const me = await fetch(`${s.baseUrl}/api/auth/me`, { headers: { cookie } });
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ email: EMAIL, name: null, isAdmin: false });

    expect((await fetch(`${s.baseUrl}/api/auth/me`)).status).toBe(401);
    const forged = await fetch(`${s.baseUrl}/api/auth/me`, {
      headers: { cookie: 'klk_session=abc.def.ghi' },
    });
    expect(forged.status).toBe(401);
  });

  it('blocks the 6th attempt within a minute from one address', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await login(EMAIL, 'wrong', '10.0.4.1')).status);
    expect(statuses.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
    expect(statuses[5]).toBe(429);
    // Another address is not affected.
    expect((await login(EMAIL, PASSWORD, '10.0.4.2')).status).toBe(200);
  });

  it('clears the cookie on logout', async () => {
    const res = await fetch(`${s.baseUrl}/api/auth/logout`, { method: 'POST' });
    expect(res.status).toBe(204);
    expect(sessionCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('rejects unknown fields in the login body', async () => {
    const res = await fetch(`${s.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.5.1' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD, admin: true }),
    });
    expect(res.status).toBe(400);
  });

  it('logs every successful login in the audit log', async () => {
    const n = await s.prisma.domainEvent.count({ where: { type: 'HOST_LOGGED_IN' } });
    expect(n).toBeGreaterThan(0);
  });
});
