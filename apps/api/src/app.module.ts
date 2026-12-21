import { DynamicModule, Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { AuthModule } from './auth/auth.module';
import { ConfigModule } from './config/config.module';
import type { Runtime } from './config/env';
import { GameModule } from './game/game.module';
import { HealthModule } from './health/health.module';
import { IvrModule } from './ivr/ivr.module';
import { LoggingModule } from './logging/logging.module';
import { NotifyModule } from './notify/notify.module';
import { ParticipantsModule } from './participants/participants.module';
import { PrismaModule } from './prisma/prisma.module';
import { QuizModule } from './quiz/quiz.module';
import { RealtimeModule } from './realtime/realtime.module';
import { SystemModule } from './system/system.module';

@Module({})
export class AppModule {
  /**
   * `server` (a long-running process, behind Caddy) pushes live updates over a socket.
   * `serverless` (Vercel) cannot hold connections open: dashboards poll instead.
   */
  static for(runtime: Runtime = 'server'): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule,
        LoggingModule,
        PrismaModule,
        NotifyModule,
        SystemModule,
        ParticipantsModule,
        AuthModule,
        HealthModule,
        QuizModule,
        GameModule,
        IvrModule,
        AdminModule,
        ...(runtime === 'server' ? [RealtimeModule] : []),
      ],
    };
  }
}
