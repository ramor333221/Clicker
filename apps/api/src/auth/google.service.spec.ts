import { generateKeyPair, SignJWT, type KeyLike } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env';
import { GoogleService } from './google.service';

let priv: KeyLike;
let pub: KeyLike;
beforeAll(async () => {
  ({ privateKey: priv, publicKey: pub } = await generateKeyPair('RS256'));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function service() {
  const g = new GoogleService({
    JWT_SECRET: 'x'.repeat(32),
    WEB_ORIGIN: 'https://app.example',
    GOOGLE_CLIENT_ID: 'client',
    GOOGLE_CLIENT_SECRET: 'secret',
  } as Env);
  g.keys = () => Promise.resolve(pub);
  return g;
}

async function begun(g: GoogleService) {
  const { url, cookie } = await g.begin();
  const q = new URL(url).searchParams;
  return { q, cookie, state: q.get('state') ?? '', nonce: q.get('nonce') ?? '' };
}

/** Google's answer to the code, with some claims changed. */
async function answer(nonce: string, change: Record<string, unknown> = {}, audience = 'client') {
  const id_token = await new SignJWT({
    email: 'Dana@Gmail.com',
    email_verified: true,
    name: 'Dana',
    nonce,
    ...change,
  })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer('https://accounts.google.com')
    .setAudience(audience)
    .setSubject('g-1')
    .setExpirationTime('5m')
    .sign(priv);
  const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id_token })));
  vi.stubGlobal('fetch', f);
  return f;
}

describe('Google login', () => {
  it('asks Google only for name and email, with state, nonce and PKCE', async () => {
    const { q, state, nonce } = await begun(service());
    expect(q.get('redirect_uri')).toBe('https://app.example/api/auth/google/callback');
    expect(q.get('scope')).toBe('openid email profile');
    expect(q.get('code_challenge_method')).toBe('S256');
    expect(state).not.toBe('');
    expect(nonce).not.toBe('');
  });

  it('returns the confirmed identity', async () => {
    const g = service();
    const { cookie, state, nonce } = await begun(g);
    await answer(nonce);
    expect(await g.finish(cookie, state, 'code')).toEqual({
      googleId: 'g-1',
      email: 'dana@gmail.com',
      name: 'Dana',
    });
  });

  it('refuses a foreign state or a missing or forged cookie, without calling Google', async () => {
    const g = service();
    const { cookie, state, nonce } = await begun(g);
    const f = await answer(nonce);
    await expect(g.finish(cookie, 'other', 'code')).rejects.toThrow('state');
    await expect(g.finish(undefined, state, 'code')).rejects.toThrow('incomplete');
    await expect(g.finish(cookie.slice(0, -4), state, 'code')).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });

  it('refuses a wrong nonce, a wrong audience, or an unconfirmed email', async () => {
    const g = service();
    const { cookie, state, nonce } = await begun(g);
    await answer('other');
    await expect(g.finish(cookie, state, 'code')).rejects.toThrow('nonce');
    await answer(nonce, {}, 'someone-else');
    await expect(g.finish(cookie, state, 'code')).rejects.toThrow();
    await answer(nonce, { email_verified: false });
    await expect(g.finish(cookie, state, 'code')).rejects.toThrow('confirmed');
  });
});
