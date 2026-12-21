import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PublicController } from './public.controller';
import { RetentionController } from './retention.controller';
import { RetentionService } from './retention.service';
import { SafeModeGuard } from './safe-mode.guard';
import { SystemController } from './system.controller';
import { SystemService } from './system.service';

@Global()
@Module({
  controllers: [SystemController, PublicController, RetentionController],
  providers: [SystemService, RetentionService, { provide: APP_GUARD, useClass: SafeModeGuard }],
  exports: [SystemService],
})
export class SystemModule {}
