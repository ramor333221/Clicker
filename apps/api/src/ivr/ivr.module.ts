import { Module } from '@nestjs/common';
import { CallFlowService } from './call-flow.service';
import { YemotController } from './yemot.controller';
import { YemotTokenGuard } from './yemot-token.guard';

@Module({
  controllers: [YemotController],
  providers: [CallFlowService, YemotTokenGuard],
})
export class IvrModule {}
