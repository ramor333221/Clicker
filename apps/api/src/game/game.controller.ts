import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  GameActionSchema,
  QuestionOrderSchema,
  ScreenBoardSchema,
  PartScreenSchema,
  type PartScreen,
  ScreenLangSchema,
  CorrectOptionSchema,
  type ScreenLang,
  type CorrectOption,
  StartGameSchema,
  type GameAction,
  type QuestionOrder,
  type ScreenBoard,
  type StartGame,
} from '@klikerim/contracts';
import { HostAuthGuard } from '../auth/auth.guard';
import { CurrentHost } from '../auth/current-host.decorator';
import type { Actor } from '../auth/actor';
import { ZodPipe } from '../common/zod.pipe';
import { pinToShow } from './approval';
import { GameService } from './game.service';

@Controller('api/games')
@UseGuards(HostAuthGuard)
export class GameController {
  constructor(private readonly games: GameService) {}

  @Get()
  list(@CurrentHost() host: Actor) {
    return this.games.list(host);
  }

  @Post()
  async start(@CurrentHost() host: Actor, @Body(new ZodPipe(StartGameSchema)) body: StartGame) {
    const s = await this.games.startGame(host, body.quizId, body.trial);
    return { id: s.id, pin: pinToShow(s, new Date()), version: s.version };
  }

  @Get(':id')
  state(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.snapshot(host, id);
  }

  @Get(':id/results')
  results(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.results(host, id);
  }

  @Get(':id/integrity')
  integrity(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.integrity(host, id);
  }

  @Post(':id/integrity/repair')
  @HttpCode(200)
  repair(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.repairScores(host, id);
  }

  /** Puts the top 10 (or everyone) on the projector, or takes it off. */
  @Put(':id/board')
  @HttpCode(204)
  async board(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ScreenBoardSchema)) body: ScreenBoard,
  ) {
    await this.games.setBoard(host, id, body.board);
  }

  /** Puts a part's divider on the projector for a while (or until hidden), or takes it off. */
  @Put(':id/part-screen')
  @HttpCode(204)
  async partScreen(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(PartScreenSchema)) body: PartScreen,
  ) {
    await this.games.setPartScreen(host, id, body.part, body.seconds);
  }

  /** The projector's language: Hebrew or English. */
  @Put(':id/language')
  @HttpCode(204)
  async language(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(ScreenLangSchema)) body: ScreenLang,
  ) {
    await this.games.setScreenLang(host, id, body.lang);
  }

  /** Fixes a question's right answer mid-game; its answers are scored again. */
  @Put(':id/questions/:questionId/correct')
  @HttpCode(204)
  async correct(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body(new ZodPipe(CorrectOptionSchema)) body: CorrectOption,
  ) {
    await this.games.setCorrectOption(host, id, questionId, body.option);
  }

  /** The game's questions in play order (editable in the waiting room). */
  @Get(':id/order')
  order(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.games.questionOrder(host, id);
  }

  /** Sets the question order for this game only, before it starts. */
  @Put(':id/order')
  setOrder(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(QuestionOrderSchema)) body: QuestionOrder,
  ) {
    return this.games.setQuestionOrder(host, id, body.order);
  }

  @Post(':id/actions')
  async act(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(GameActionSchema)) body: GameAction,
  ) {
    const s = await this.games.act(host, id, body);
    return { id: s.id, status: s.status, version: s.version };
  }
}
