import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import {
  CreateQuizSchema,
  GameActionSchema,
  type CreateQuiz,
  type GameAction,
} from '@klikerim/contracts';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe';
import { GameService } from '../game/game.service';
import { PrismaService } from '../prisma/prisma.service';

const StartGameSchema = z.object({ quizId: z.string().uuid() }).strict();

/**
 * TEMPORARY host control for stage 2, before dashboard login exists.
 * Registered only when NODE_ENV is not "production" (see DevModule). Stage 3 replaces it
 * with authenticated endpoints that call the same GameService.
 */
@Controller('api/dev')
export class DevHostController {
  constructor(
    private readonly games: GameService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('quizzes')
  async createQuiz(@Body(new ZodPipe(CreateQuizSchema)) body: CreateQuiz) {
    const host = await this.prisma.host.upsert({
      where: { email: 'dev@klikerim.local' },
      update: {},
      create: { email: 'dev@klikerim.local', passwordHash: '!dev-only-no-login' },
    });
    return this.games.createQuiz(host.id, body);
  }

  @Post('games')
  async start(@Body(new ZodPipe(StartGameSchema)) body: z.infer<typeof StartGameSchema>) {
    const s = await this.games.startGame(body.quizId);
    return { id: s.id, pin: s.pin, version: s.version };
  }

  @Post('games/:id/actions')
  async act(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(GameActionSchema)) body: GameAction,
  ) {
    const s = await this.games.act(id, body);
    return { id: s.id, status: s.status, version: s.version };
  }

  @Get('games/:id')
  state(@Param('id', ParseUUIDPipe) id: string) {
    return this.games.snapshot(id);
  }
}
