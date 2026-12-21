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
  Post,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  AddCallerSchema,
  BlockCallerSchema,
  ImportCallersSchema,
  RenameCallerSchema,
  type AddCaller,
  type BlockCaller,
  type ImportCallers,
  type RenameCaller,
} from '@klikerim/contracts';
import { HostAuthGuard } from '../auth/auth.guard';
import { CurrentHost } from '../auth/current-host.decorator';
import type { Actor } from '../auth/actor';
import { ZodPipe } from '../common/zod.pipe';
import { CallersService } from './callers.service';

@Controller('api/callers')
@UseGuards(HostAuthGuard)
export class CallersController {
  constructor(private readonly callers: CallersService) {}

  @Get()
  list(@CurrentHost() host: Actor) {
    return this.callers.list(host);
  }

  /** One caller typed in by the host; also put into a game when `gameId` is given. */
  @Post()
  add(@CurrentHost() host: Actor, @Body(new ZodPipe(AddCallerSchema)) body: AddCaller) {
    return this.callers.addOne(host, body);
  }

  /** A list of names and phone numbers, read from Excel or CSV in the browser. */
  @Post('import')
  @HttpCode(200)
  importList(
    @CurrentHost() host: Actor,
    @Body(new ZodPipe(ImportCallersSchema)) body: ImportCallers,
  ) {
    return this.callers.importList(host, body);
  }

  @Patch(':id')
  rename(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(RenameCallerSchema)) body: RenameCaller,
  ) {
    return this.callers.rename(host, id, body.displayName);
  }

  @Post(':id/block')
  @HttpCode(204)
  async block(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(BlockCallerSchema)) body: BlockCaller,
  ) {
    await this.callers.block(host, id, body.note);
  }

  @Delete(':id/block')
  @HttpCode(204)
  async unblock(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.callers.unblock(host, id);
  }

  @Delete(':id')
  @HttpCode(204)
  async forget(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    await this.callers.forget(host, id);
  }

  @Get(':id/name.wav')
  @Header('Content-Type', 'audio/wav')
  @Header('Cache-Control', 'private, max-age=300')
  async nameAudio(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return new StreamableFile(await this.callers.nameAudio(host, id));
  }
}
