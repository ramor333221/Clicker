import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from './config/config.module';
import { GameModule } from './game/game.module';
import { HealthModule } from './health/health.module';
import { IvrModule } from './ivr/ivr.module';
import { LoggingModule } from './logging/logging.module';
import { ParticipantsModule } from './participants/participants.module';
import { PrismaModule } from './prisma/prisma.module';
import { QuizModule } from './quiz/quiz.module';
import { RealtimeModule } from './realtime/realtime.module';
import { SystemModule } from './system/system.module';

@Module({
  imports: [
    ConfigModule,
    LoggingModule,
    PrismaModule,
    SystemModule,
    ParticipantsModule,
    AuthModule,
    HealthModule,
    QuizModule,
    GameModule,
    IvrModule,
    RealtimeModule,
  ],
})
export class AppModule {}
