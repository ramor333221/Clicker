import { Body, Controller, Get, HttpCode, Put, UseGuards } from '@nestjs/common';
import { SafeModeSchema, type SafeMode } from '@klikerim/contracts';
import { HostAuthGuard } from '../auth/auth.guard';
import { CurrentHost } from '../auth/current-host.decorator';
import type { HostSession } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';
import { SystemService } from './system.service';

@Controller('api/system')
@UseGuards(HostAuthGuard)
export class SystemController {
  constructor(private readonly system: SystemService) {}

  @Get('safe-mode')
  async get() {
    return { on: await this.system.safeMode() };
  }

  @Put('safe-mode')
  @HttpCode(200)
  async set(@CurrentHost() host: HostSession, @Body(new ZodPipe(SafeModeSchema)) body: SafeMode) {
    await this.system.setSafeMode(body.on, { hostId: host.hostId, source: 'dashboard' });
    return { on: body.on };
  }
}
