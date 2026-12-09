import { Global, Module } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { PhoneCrypto } from './phone-crypto';

@Global()
@Module({
  providers: [
    {
      provide: PhoneCrypto,
      inject: [ENV],
      useFactory: (env: Env) => new PhoneCrypto(env.PHONE_HASH_KEY, env.PHONE_ENC_KEY),
    },
  ],
  exports: [PhoneCrypto],
})
export class ParticipantsModule {}
