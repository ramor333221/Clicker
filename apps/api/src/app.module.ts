import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { DevModule } from './dev/dev.module';
import { GameModule } from './game/game.module';
import { HealthModule } from './health/health.module';
import { IvrModule } from './ivr/ivr.module';
import { LoggingModule } from './logging/logging.module';
import { ParticipantsModule } from './participants/participants.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    PrismaModule,
    ParticipantsModule,
    HealthModule,
    GameModule,
    IvrModule,
    DevModule.register(process.env.NODE_ENV),
  ],
})
export class AppModule {}
