import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Actor } from './actor';
import type { AuthedRequest } from './auth.guard';

/** The logged-in host. Use only behind HostAuthGuard. */
export const CurrentHost = createParamDecorator((_: unknown, ctx: ExecutionContext): Actor => {
  const host = ctx.switchToHttp().getRequest<AuthedRequest>().hostSession;
  if (!host) throw new Error('CurrentHost used without HostAuthGuard');
  return host;
});
