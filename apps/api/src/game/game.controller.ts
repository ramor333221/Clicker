import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  GameActionSchema,
  StartGameSchema,
  type GameAction,
  type StartGame,
} from '@klikerim/contracts';
import { HostAuthGuard } from '../auth/auth.guard';
import { CurrentHost } from '../auth/current-host.decorator';
import type { HostSession } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';
import { GameService } from './game.service';

@Controller('api/games')
@UseGuards(HostAuthGuard)
export class GameController {
  constructor(private readonly games: GameService) {}

  @Get()
  list(@CurrentHost() host: HostSession) {
    return this.games.list(host.hostId);
  }

  @Post()
  async start(
    @CurrentHost() host: HostSession,
    @Body(new ZodPipe(StartGameSchema)) body: StartGame,
  ) {
    const s = await this.games.startGame(host.hostId, body.quizId);
    return { id: s.id, pin: s.pin, version: s.version };
  }

  @Get(':id')
  state(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.snapshot(host.hostId, id);
  }

  @Get(':id/results')
  results(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.results(host.hostId, id);
  }

  @Get(':id/integrity')
  integrity(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.integrity(host.hostId, id);
  }

  @Post(':id/integrity/repair')
  @HttpCode(200)
  repair(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.repairScores(host.hostId, id);
  }

  @Post(':id/actions')
  async act(
    @CurrentHost() host: HostSession,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(GameActionSchema)) body: GameAction,
  ) {
    const s = await this.games.act(host.hostId, id, body);
    return { id: s.id, status: s.status, version: s.version };
  }
}
