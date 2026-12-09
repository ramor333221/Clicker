import { Global, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth.controller';
import { HostAuthGuard } from './auth.guard';
import { SessionService } from './session.service';

@Global()
@Module({
  imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 60 }])],
  controllers: [AuthController],
  providers: [SessionService, HostAuthGuard],
  exports: [SessionService, HostAuthGuard],
})
export class AuthModule {}
