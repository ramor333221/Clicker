import { Global, Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthController } from './auth.controller';
import { AdminGuard, HostAuthGuard } from './auth.guard';
import { SessionService } from './session.service';

@Global()
@Module({
  imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 60 }])],
  controllers: [AuthController],
  providers: [SessionService, HostAuthGuard, AdminGuard],
  exports: [SessionService, HostAuthGuard, AdminGuard],
})
export class AuthModule {}
