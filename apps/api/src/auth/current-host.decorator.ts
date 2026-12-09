import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthedRequest } from './auth.guard';
import type { HostSession } from './session.service';

/** The logged-in host. Use only behind HostAuthGuard. */
export const CurrentHost = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): HostSession => {
    const host = ctx.switchToHttp().getRequest<AuthedRequest>().hostSession;
    if (!host) throw new Error('CurrentHost used without HostAuthGuard');
    return host;
  },
);
