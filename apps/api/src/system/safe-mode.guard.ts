import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { SystemService } from './system.service';

/**
 * Safe mode makes the dashboard read-only: every host request that changes something is refused,
 * except logging in and out and switching safe mode itself. Applied to the whole app.
 */
@Injectable()
export class SafeModeGuard implements CanActivate {
  constructor(private readonly system: SystemService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<Request>();
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return true;
    const path = req.path;
    if (!path.startsWith('/api/')) return true; // the phone endpoint has its own closed message
    if (path.startsWith('/api/auth/') || path === '/api/system/safe-mode') return true;
    if (await this.system.safeMode()) {
      throw new ServiceUnavailableException({
        code: 'SAFE_MODE',
        message: 'Safe mode is on: the dashboard is read-only',
      });
    }
    return true;
  }
}
