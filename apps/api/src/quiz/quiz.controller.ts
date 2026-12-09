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
import { CreateQuizSchema, type CreateQuiz } from '@klikerim/contracts';
import { HostAuthGuard } from '../auth/auth.guard';
import { CurrentHost } from '../auth/current-host.decorator';
import type { HostSession } from '../auth/session.service';
import { ZodPipe } from '../common/zod.pipe';
import { QuizService } from './quiz.service';

@Controller('api/quizzes')
@UseGuards(HostAuthGuard)
export class QuizController {
  constructor(private readonly quizzes: QuizService) {}

  @Get()
  list(@CurrentHost() host: HostSession) {
    return this.quizzes.list(host.hostId);
  }

  @Post()
  create(@CurrentHost() host: HostSession, @Body(new ZodPipe(CreateQuizSchema)) body: CreateQuiz) {
    return this.quizzes.create(host.hostId, body);
  }

  @Get(':id')
  get(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.get(host.hostId, id);
  }

  @Put(':id')
  update(
    @CurrentHost() host: HostSession,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodPipe(CreateQuizSchema)) body: CreateQuiz,
  ) {
    return this.quizzes.update(host.hostId, id, body);
  }

  @Post(':id/duplicate')
  duplicate(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.duplicate(host.hostId, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentHost() host: HostSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.quizzes.remove(host.hostId, id);
  }
}
