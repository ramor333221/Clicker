import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateQuiz } from '@klikerim/contracts';
import type { Prisma } from '@prisma/client';
import { toQuestionView } from '../game/game-view';
import { PrismaService } from '../prisma/prisma.service';

/** A host's quizzes. Every query is limited to the host's own rows. */
@Injectable()
export class QuizService {
  constructor(private readonly prisma: PrismaService) {}

  async list(hostId: string) {
    const quizzes = await this.prisma.quiz.findMany({
      where: { hostId },
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { questions: true, sessions: true } } },
    });
    return quizzes.map((q) => ({
      id: q.id,
      title: q.title,
      mode: q.mode,
      questionCount: q._count.questions,
      gameCount: q._count.sessions,
      updatedAt: q.updatedAt,
    }));
  }

  async get(hostId: string, id: string) {
    const q = await this.prisma.quiz.findFirst({
      where: { id, hostId },
      include: {
        questions: { orderBy: { position: 'asc' } },
        _count: { select: { sessions: true } },
      },
    });
    if (!q) throw new NotFoundException('Quiz not found');
    return {
      id: q.id,
      title: q.title,
      mode: q.mode,
      /** A quiz that has been played is read-only, so past results keep their questions. */
      locked: q._count.sessions > 0,
      questions: q.questions.map(toQuestionView),
    };
  }

  async create(hostId: string, input: CreateQuiz): Promise<{ id: string }> {
    return this.prisma.$transaction(async (db) => {
      const quiz = await db.quiz.create({
        data: { hostId, title: input.title, mode: input.mode, questions: { create: rows(input) } },
        select: { id: true },
      });
      await db.domainEvent.create({
        data: { type: 'QUIZ_CREATED', payload: { hostId, quizId: quiz.id } },
      });
      return quiz;
    });
  }

  /** Replaces title, mode and questions. Refused once the quiz has been played: duplicate it instead. */
  async update(hostId: string, id: string, input: CreateQuiz): Promise<{ id: string }> {
    return this.prisma.$transaction(async (db) => {
      const q = await this.owned(db, hostId, id);
      if (q._count.sessions > 0) {
        throw new ConflictException('This quiz has been played; duplicate it to make changes');
      }
      await db.question.deleteMany({ where: { quizId: id } });
      await db.quiz.update({
        where: { id },
        data: { title: input.title, mode: input.mode, questions: { create: rows(input) } },
      });
      await db.domainEvent.create({
        data: { type: 'QUIZ_UPDATED', payload: { hostId, quizId: id } },
      });
      return { id };
    });
  }

  async duplicate(hostId: string, id: string): Promise<{ id: string }> {
    const q = await this.get(hostId, id);
    return this.create(hostId, {
      title: `${q.title} (עותק)`.slice(0, 120),
      mode: q.mode,
      questions: q.questions.map((x) => ({
        text: x.text,
        options: x.options,
        correctOption: x.correctOption,
        timeLimitSec: x.timeLimitSec,
      })),
    });
  }

  async remove(hostId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (db) => {
      await this.owned(db, hostId, id);
      const live = await db.gameSession.count({ where: { quizId: id, status: { not: 'ENDED' } } });
      if (live > 0) throw new ConflictException('End the running game first');
      await db.quiz.delete({ where: { id } });
      await db.domainEvent.create({
        data: { type: 'QUIZ_DELETED', payload: { hostId, quizId: id } },
      });
    });
  }

  private async owned(db: Prisma.TransactionClient, hostId: string, id: string) {
    const q = await db.quiz.findFirst({
      where: { id, hostId },
      include: { _count: { select: { sessions: true } } },
    });
    if (!q) throw new NotFoundException('Quiz not found');
    return q;
  }
}

function rows(input: CreateQuiz) {
  return input.questions.map((q, i) => ({
    position: i + 1,
    text: q.text,
    options: q.options,
    correctOption: q.correctOption,
    timeLimitSec: q.timeLimitSec,
  }));
}
