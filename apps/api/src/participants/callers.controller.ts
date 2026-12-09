import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { RenameCallerSchema, type RenameCaller } from '@klikerim/contracts';
import { HostAuthGuard } from '../auth/auth.guard';
import { CurrentHost } from '../auth/current-host.decorator';
import type { HostSession } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';
import { CallersService } from './callers.service';

@Controller('api/callers')
@UseGuards(HostAuthGuard)
export class CallersController {
  constructor(private readonly callers: CallersService) {}

  @Get()
  list(@CurrentHost() host: HostSession) {
    return this.callers.list(host.hostId);
  }

  @Patch(':id')
  rename(
    @CurrentHost() host: HostSession,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(RenameCallerSchema)) body: RenameCaller,
  ) {
    return this.callers.rename(host.hostId, id, body.displayName);
  }

  @Delete(':id')
  @HttpCode(204)
  async forget(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    await this.callers.forget(host.hostId, id);
  }

  @Get(':id/name.wav')
  @Header('Content-Type', 'audio/wav')
  @Header('Cache-Control', 'private, max-age=300')
  async nameAudio(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    return new StreamableFile(await this.callers.nameAudio(host.hostId, id));
  }
}
