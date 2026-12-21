import { Inject, Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTVerifyGetKey } from 'jose';
import { createHash, randomBytes } from 'node:crypto';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const FLOW_ISSUER = 'klikerim-google';

/** Holds one login attempt between leaving for Google and coming back. */
export const FLOW_COOKIE = 'klk_google';
export const FLOW_TTL_SEC = 10 * 60;

export interface GoogleIdentity {
  googleId: string;
  /** Lower-case, and confirmed by Google as belonging to this person. */
  email: string;
  name: string | null;
}

/**
 * "Log in with Google": the authorization-code flow with PKCE, all on the server. The client
 * secret and Google's tokens never reach the browser, and the tokens are not kept.
 */
@Injectable()
export class GoogleService {
  private readonly key: Uint8Array;
  private readonly redirectUri: string;
  /** Google's public keys; replaced in unit tests. */
  keys: JWTVerifyGetKey = createRemoteJWKSet(new URL(KEYS_URL));

  constructor(@Inject(ENV) private readonly env: Env) {
    this.key = new TextEncoder().encode(env.JWT_SECRET);
    this.redirectUri = `${env.WEB_ORIGIN}/api/auth/google/callback`;
  }

  get enabled(): boolean {
    return Boolean(this.env.GOOGLE_CLIENT_ID && this.env.GOOGLE_CLIENT_SECRET);
  }

  /** Google's page to send the browser to, and the signed cookie that proves who comes back. */
  async begin(): Promise<{ url: string; cookie: string }> {
    const state = randomBytes(24).toString('base64url');
    const nonce = randomBytes(24).toString('base64url');
    const verifier = randomBytes(48).toString('base64url');
    const cookie = await new SignJWT({ state, nonce, verifier })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(FLOW_ISSUER)
      .setExpirationTime(`${FLOW_TTL_SEC}s`)
      .sign(this.key);
    const url = new URL(AUTH_URL);
    url.search = new URLSearchParams({
      client_id: this.env.GOOGLE_CLIENT_ID ?? '',
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return { url: url.toString(), cookie };
  }

  /** Who came back from Google. Throws when anything does not match. */
  async finish(
    cookie: string | undefined,
    state: string | undefined,
    code: string | undefined,
  ): Promise<GoogleIdentity> {
    if (!cookie || !state || !code) throw new Error('incomplete answer');
    const { payload: flow } = await jwtVerify(cookie, this.key, {
      issuer: FLOW_ISSUER,
      algorithms: ['HS256'],
    });
    if (flow.state !== state) throw new Error('state does not match');

    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: this.env.GOOGLE_CLIENT_ID ?? '',
        client_secret: this.env.GOOGLE_CLIENT_SECRET ?? '',
        redirect_uri: this.redirectUri,
        code_verifier: String(flow.verifier),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
    // `error` is a fixed word such as invalid_client; it holds no secret.
    if (!res.ok || !body.id_token) {
      throw new Error(`token refused: ${res.status} ${body.error ?? ''}`);
    }

    const { payload: id } = await jwtVerify(body.id_token, this.keys, {
      issuer: ISSUERS,
      audience: this.env.GOOGLE_CLIENT_ID ?? '',
      algorithms: ['RS256'],
    });
    if (id.nonce !== flow.nonce) throw new Error('nonce does not match');
    if (typeof id.sub !== 'string' || typeof id.email !== 'string' || id.email_verified !== true) {
      throw new Error('no confirmed email');
    }
    const name = typeof id.name === 'string' ? id.name.trim().slice(0, 60) : '';
    return { googleId: id.sub, email: id.email.trim().toLowerCase(), name: name || null };
  }
}
