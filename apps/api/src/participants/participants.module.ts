import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { CallersController } from './callers.controller';
import { CallersService } from './callers.service';
import { PhoneCrypto } from './phone-crypto';
import { YemotFiles } from './yemot-files';

@Global()
@Module({
  controllers: [CallersController],
  providers: [
    CallersService,
    YemotFiles,
    {
      provide: PhoneCrypto,
      inject: [ENV],
      useFactory: (env: Env) => new PhoneCrypto(env.PHONE_HASH_KEY, env.PHONE_ENC_KEY),
    },
  ],
  exports: [PhoneCrypto, YemotFiles],
})
export class ParticipantsModule {}
