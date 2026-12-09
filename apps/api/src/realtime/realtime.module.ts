import { Module } from '@nestjs/common';
import { GameModule } from '../game/game.module';
import { GameListenerService } from './game-listener.service';
import { RealtimeGateway } from './realtime.gateway';

@Module({
  imports: [GameModule],
  providers: [GameListenerService, RealtimeGateway],
})
export class RealtimeModule {}
