import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SafeModeGuard } from './safe-mode.guard';
import { SystemController } from './system.controller';
import { SystemService } from './system.service';

@Global()
@Module({
  controllers: [SystemController],
  providers: [SystemService, { provide: APP_GUARD, useClass: SafeModeGuard }],
  exports: [SystemService],
})
export class SystemModule {}
