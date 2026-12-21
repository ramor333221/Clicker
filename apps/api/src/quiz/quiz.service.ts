import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateQuiz, PartTheme, QuizParts } from '@klikerim/contracts';
import type { Prisma } from '@prisma/client';
import { ownedBy, type Actor } from '../auth/actor';
import { toQuestionView } from '../game/game-view';
import { PrismaService } from '../prisma/prisma.service';

/** A host's quizzes. Every query is limited to the host's own rows; the admin sees all. */
@Injectable()
export class QuizService {
  constructor(private readonly prisma: PrismaService) {}

  async list(actor: Actor) {
    const quizzes = await this.prisma.quiz.findMany({
      where: ownedBy(actor),
      orderBy: { updatedAt: 'desc' },
      include: {
        _count: { select: { questions: true, sessions: { where: REAL } } },
        sessions: { where: approvedNow(), select: { id: true }, take: 1 },
        host: { select: { email: true, name: true } },
      },
    });
    return quizzes.map((q) => ({
      /** Whose quiz it is; shown to the admin for other hosts' quizzes. */
      owner: q.hostId === actor.hostId ? null : (q.host.name ?? q.host.email),
      id: q.id,
      title: q.title,
      mode: q.mode,
      questionCount: q._count.questions,
      gameCount: q._count.sessions,
      /** A trial game may be opened: until the admin approves the quiz (always, for the admin). */
      canTry: actor.isAdmin || q.sessions.length === 0,
      updatedAt: q.updatedAt,
    }));
  }

  async get(actor: Actor, id: string) {
    const q = await this.prisma.quiz.findFirst({
      where: { id, ...ownedBy(actor) },
      include: {
        questions: { orderBy: { position: 'asc' } },
        sessions: { where: approvedNow(), select: { id: true }, take: 1 },
        _count: { select: { sessions: { where: REAL } } },
      },
    });
    if (!q) throw new NotFoundException('Quiz not found');
    return {
      id: q.id,
      title: q.title,
      mode: q.mode,
      finalMessage: q.finalMessage,
      /** A quiz that has been played is read-only, so past results keep their questions. */
      locked: q._count.sessions > 0,
      canTry: actor.isAdmin || q.sessions.length === 0,
      questions: q.questions.map(toQuestionView),
    };
  }

  async create(actor: Actor, input: CreateQuiz): Promise<{ id: string }> {
    return this.prisma.$transaction(async (db) => {
      const quiz = await db.quiz.create({
        data: {
          hostId: actor.hostId,
          title: input.title,
          mode: input.mode,
          finalMessage: input.finalMessage,
          questions: { create: rows(input) },
        },
        select: { id: true },
      });
      await db.domainEvent.create({
        data: { type: 'QUIZ_CREATED', payload: { hostId: actor.hostId, quizId: quiz.id } },
      });
      return quiz;
    });
  }

  /** Replaces title, mode and questions. Refused once the quiz has been played: duplicate it instead. */
  async update(actor: Actor, id: string, input: CreateQuiz): Promise<{ id: string }> {
    return this.prisma.$transaction(async (db) => {
      const q = await this.owned(db, actor, id);
      if (q._count.sessions > 0) {
        throw new ConflictException('This quiz has been played; duplicate it to make changes');
      }
      const before = await db.question.findMany({
        where: { quizId: id },
        orderBy: { position: 'asc' },
      });
      const after = rows(input);
      const changed =
        before.length !== after.length ||
        after.some((r, i) =>
          Object.entries(r).some(
            ([k, v]) => JSON.stringify(before[i]![k as keyof typeof r]) !== JSON.stringify(v),
          ),
        );
      if (changed) {
        // Trials of the old questions go with them: their answers would have nothing to point at.
        const trial = { quizId: id, trialUntil: { not: null } };
        await db.callState.deleteMany({ where: { session: trial } });
        await db.gameSession.deleteMany({ where: trial });
        await db.question.deleteMany({ where: { quizId: id } });
      }
      await db.quiz.update({
        where: { id },
        data: {
          title: input.title,
          mode: input.mode,
          finalMessage: input.finalMessage,
          ...(changed && { questions: { create: after } }),
        },
      });
      await db.domainEvent.create({
        data: { type: 'QUIZ_UPDATED', payload: { hostId: actor.hostId, quizId: id } },
      });
      return { id };
    });
  }

  /**
   * Replaces only the quiz's parts (titles and looks of the dividers); questions, answers and
   * results are untouched, so this works on a quiz that has been played too.
   */
  async setParts(actor: Actor, id: string, input: QuizParts): Promise<{ id: string }> {
    return this.prisma.$transaction(async (db) => {
      await this.owned(db, actor, id);
      const ids = new Set(
        (await db.question.findMany({ where: { quizId: id }, select: { id: true } })).map(
          (q) => q.id,
        ),
      );
      if (input.parts.some((p) => !ids.has(p.questionId))) {
        throw new BadRequestException('A part points at a question that is not in this quiz');
      }
      await db.question.updateMany({
        where: { quizId: id },
        data: { partTitle: null, partTheme: null },
      });
      for (const p of input.parts) {
        await db.question.update({
          where: { id: p.questionId },
          data: { partTitle: p.title, partTheme: p.theme },
        });
      }
      if (input.finalMessage !== undefined) {
        await db.quiz.update({ where: { id }, data: { finalMessage: input.finalMessage } });
      }
      await db.domainEvent.create({
        data: {
          type: 'QUIZ_PARTS_UPDATED',
          payload: { hostId: actor.hostId, quizId: id, parts: input.parts.length },
        },
      });
      return { id };
    });
  }

  async duplicate(actor: Actor, id: string): Promise<{ id: string }> {
    const q = await this.get(actor, id);
    return this.create(actor, {
      title: `${q.title} (עותק)`.slice(0, 120),
      mode: q.mode,
      finalMessage: q.finalMessage,
      questions: q.questions.map((x) => ({
        text: x.text,
        options: x.options,
        correctOption: x.correctOption,
        timeLimitSec: x.timeLimitSec,
        practice: x.practice ?? false,
        part: x.part ? { title: x.part.title, theme: x.part.theme as PartTheme } : null,
      })),
    });
  }

  async remove(actor: Actor, id: string): Promise<void> {
    await this.prisma.$transaction(async (db) => {
      await this.owned(db, actor, id);
      const live = await db.gameSession.count({
        where: { quizId: id, status: { not: 'ENDED' }, ...REAL },
      });
      if (live > 0) throw new ConflictException('End the running game first');
      await db.quiz.delete({ where: { id } });
      await db.domainEvent.create({
        data: { type: 'QUIZ_DELETED', payload: { hostId: actor.hostId, quizId: id } },
      });
    });
  }

  private async owned(db: Prisma.TransactionClient, actor: Actor, id: string) {
    const q = await db.quiz.findFirst({
      where: { id, ...ownedBy(actor) },
      include: { _count: { select: { sessions: { where: REAL } } } },
    });
    if (!q) throw new NotFoundException('Quiz not found');
    return q;
  }
}

/** Trials do not count as games: they neither lock a quiz nor stop deleting it. */
const REAL = { trialUntil: null } as const;

/** The admin approved a game of the quiz, and the approval still holds. */
const approvedNow = () => ({
  approval: 'APPROVED' as const,
  approvedUntil: { gt: new Date() },
});

function rows(input: CreateQuiz) {
  return input.questions.map((q, i) => ({
    position: i + 1,
    text: q.text,
    options: q.options,
    correctOption: q.correctOption,
    timeLimitSec: q.timeLimitSec,
    practice: q.practice,
    partTitle: q.part?.title ?? null,
    partTheme: q.part?.theme ?? null,
  }));
}
