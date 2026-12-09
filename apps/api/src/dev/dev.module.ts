import { DynamicModule, Module } from '@nestjs/common';
import { GameModule } from '../game/game.module';
import { DevHostController } from './dev-host.controller';

/** Adds the unauthenticated dev host endpoints only outside production. */
@Module({})
export class DevModule {
  static register(nodeEnv: string | undefined): DynamicModule {
    const enabled = nodeEnv !== 'production';
    return {
      module: DevModule,
      imports: enabled ? [GameModule] : [],
      controllers: enabled ? [DevHostController] : [],
    };
  }
}
