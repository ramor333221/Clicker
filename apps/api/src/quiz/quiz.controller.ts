import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  CreateQuizSchema,
  QuizPartsSchema,
  type CreateQuiz,
  type QuizParts,
} from '@klikerim/contracts';
import { HostAuthGuard } from '../auth/auth.guard';
import { CurrentHost } from '../auth/current-host.decorator';
import type { Actor } from '../auth/actor';
import { ZodPipe } from '../common/zod.pipe';
import { QuizService } from './quiz.service';

@Controller('api/quizzes')
@UseGuards(HostAuthGuard)
export class QuizController {
  constructor(private readonly quizzes: QuizService) {}

  @Get()
  list(@CurrentHost() host: Actor) {
    return this.quizzes.list(host);
  }

  @Post()
  create(@CurrentHost() host: Actor, @Body(new ZodPipe(CreateQuizSchema)) body: CreateQuiz) {
    return this.quizzes.create(host, body);
  }

  @Get(':id')
  get(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.get(host, id);
  }

  @Put(':id')
  update(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CreateQuizSchema)) body: CreateQuiz,
  ) {
    return this.quizzes.update(host, id, body);
  }

  /** Only the dividers between parts; allowed after the quiz has been played. */
  @Put(':id/parts')
  setParts(
    @CurrentHost() host: Actor,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(QuizPartsSchema)) body: QuizParts,
  ) {
    return this.quizzes.setParts(host, id, body);
  }

  @Post(':id/duplicate')
  duplicate(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.duplicate(host, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentHost() host: Actor, @Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.remove(host, id);
  }
}
