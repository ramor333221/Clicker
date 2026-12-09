import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { BlockList, isIP } from 'node:net';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

/**
 * Only Yemot knows the token in the extension link. A wrong or missing token gets 403.
 * With YEMOT_ALLOWED_IPS set, requests from any other address get 403 too.
 */
@Injectable()
export class YemotTokenGuard implements CanActivate {
  private readonly expected: Buffer;
  private readonly allowed: BlockList | null;

  constructor(@Inject(ENV) env: Env) {
    this.expected = digest(env.YEMOT_TOKEN);
    this.allowed = env.YEMOT_ALLOWED_IPS ? allowList(env.YEMOT_ALLOWED_IPS) : null;
  }

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request>();
    if (this.allowed && !allows(this.allowed, req.ip ?? '')) throw new ForbiddenException();
    const raw = req.query.token ?? (req.body as Record<string, unknown> | undefined)?.token;
    const token = typeof raw === 'string' ? raw : '';
    // Compare fixed-length digests in constant time so the token cannot be guessed byte by byte.
    if (!token || !timingSafeEqual(digest(token), this.expected)) {
      throw new ForbiddenException();
    }
    return true;
  }
}

function digest(s: string): Buffer {
  return createHash('sha256').update(s).digest();
}

/** "1.2.3.4, 5.6.0.0/16" -> a list of addresses and ranges. Throws on a malformed entry. */
export function allowList(spec: string): BlockList {
  const list = new BlockList();
  for (const raw of spec
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)) {
    const [addr = '', bits] = raw.split('/');
    const family = isIP(addr) === 6 ? 'ipv6' : 'ipv4';
    if (!isIP(addr)) throw new Error(`YEMOT_ALLOWED_IPS: not an address: ${raw}`);
    if (bits === undefined) list.addAddress(addr, family);
    else list.addSubnet(addr, Number(bits), family);
  }
  return list;
}

export function allows(list: BlockList, ip: string): boolean {
  const plain = ip.startsWith('::ffff:') ? ip.slice(7) : ip; // IPv4 seen through IPv6
  const family = isIP(plain);
  return family !== 0 && list.check(plain, family === 6 ? 'ipv6' : 'ipv4');
}
