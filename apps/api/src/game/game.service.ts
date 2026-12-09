import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { CreateQuiz, GameAction } from '@klikerim/contracts';
import {
  closeQuestion,
  DomainError,
  effectiveStatus,
  endGame,
  generatePin,
  openNextQuestion,
  pauseGame,
  resumeGame,
  type QuestionRef,
  type Transition,
} from '@klikerim/domain';
import { Prisma, type GameSession } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { toQuestionView } from './game-view';

/** Host-side game control. Used by the dev endpoints now and by the dashboard in stage 3. */
@Injectable()
export class GameService {
  constructor(private readonly prisma: PrismaService) {}

  async createQuiz(hostId: string, input: CreateQuiz): Promise<{ id: string }> {
    const quiz = await this.prisma.quiz.create({
      data: {
        hostId,
        title: input.title,
        mode: input.mode,
        questions: {
          create: input.questions.map((q, i) => ({
            position: i + 1,
            text: q.text,
            options: q.options,
            correctOption: q.correctOption,
            timeLimitSec: q.timeLimitSec,
          })),
        },
      },
      select: { id: true },
    });
    return quiz;
  }

  /** Starts a game in the lobby with a fresh PIN; retries if the PIN is taken by an active game. */
  async startGame(quizId: string): Promise<GameSession> {
    const quiz = await this.prisma.quiz.findUnique({ where: { id: quizId }, select: { id: true } });
    if (!quiz) throw new NotFoundException('Quiz not found');
    for (let attempt = 0; attempt < 8; attempt++) {
      const pin = generatePin(() => randomInt(0, 1_000_000) / 1_000_000);
      try {
        return await this.prisma.$transaction(async (db) => {
          const s = await db.gameSession.create({ data: { quizId, pin } });
          await db.domainEvent.create({
            data: { sessionId: s.id, type: 'GAME_STARTED', payload: { quizId } },
          });
          return s;
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
        throw e;
      }
    }
    throw new ConflictException('Could not allocate a free PIN');
  }

  /**
   * Applies a host action. The update only succeeds if the game is still at the version the host
   * saw, so two dashboard tabs cannot advance the same game twice.
   */
  async act(
    sessionId: string,
    { action, version }: GameAction,
    now: Date = new Date(),
  ): Promise<GameSession> {
    return this.prisma.$transaction(async (db) => {
      const s = await db.gameSession.findUnique({ where: { id: sessionId } });
      if (!s) throw new NotFoundException('Game not found');
      if (s.version !== version)
        throw new ConflictException({ message: 'Game changed', version: s.version });

      let t: Transition;
      try {
        t = await this.transition(db, s, action, now);
      } catch (e) {
        if (e instanceof DomainError)
          throw new UnprocessableEntityException({ code: e.code, message: e.message });
        throw e;
      }

      const updated = await db.gameSession.updateMany({
        where: { id: sessionId, version },
        data: { ...t.patch, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException({ message: 'Game changed' });

      // Resume: every caller's personal deadline moves forward by the length of the pause.
      if (t.shiftMs && s.currentQuestionId) {
        await db.$executeRaw`
          UPDATE call_states
          SET question_heard_at = question_heard_at + make_interval(secs => ${t.shiftMs / 1000})
          WHERE session_id = ${sessionId}::uuid AND question_id = ${s.currentQuestionId}::uuid
            AND question_heard_at IS NOT NULL`;
      }

      await db.domainEvent.create({
        data: {
          sessionId,
          type: t.event.type,
          payload: t.event as unknown as Prisma.InputJsonValue,
        },
      });
      return db.gameSession.findUniqueOrThrow({ where: { id: sessionId } });
    });
  }

  private async transition(
    db: Prisma.TransactionClient,
    s: GameSession,
    action: GameAction['action'],
    now: Date,
  ): Promise<Transition> {
    switch (action) {
      case 'OPEN_NEXT': {
        const qs = await db.question.findMany({ where: { quizId: s.quizId } });
        const refs: QuestionRef[] = qs.map((q) => toQuestionView(q));
        return openNextQuestion(s, refs, now);
      }
      case 'CLOSE':
        // Also valid after the close time has passed: it then just records the close.
        return closeQuestion(s, now);
      case 'PAUSE':
        return pauseGame(s, now);
      case 'RESUME':
        return resumeGame(s, now);
      case 'END':
        return endGame(s, now);
    }
  }

  /** Live state for the host: current question, answer counts per key and the top 10. */
  async snapshot(sessionId: string, now: Date = new Date()) {
    const s = await this.prisma.gameSession.findUnique({
      where: { id: sessionId },
      include: { quiz: { select: { title: true, mode: true } } },
    });
    if (!s) throw new NotFoundException('Game not found');
    const [question, counts, connected, top] = await Promise.all([
      s.currentQuestionId
        ? this.prisma.question.findUnique({ where: { id: s.currentQuestionId } })
        : null,
      s.currentQuestionId
        ? this.prisma.answer.groupBy({
            by: ['option'],
            where: { sessionId, questionId: s.currentQuestionId, voided: false },
            _count: { _all: true },
          })
        : [],
      this.prisma.callState.count({ where: { sessionId, endedAt: null } }),
      this.prisma.sessionParticipant.findMany({
        where: { sessionId },
        orderBy: [{ score: 'desc' }, { totalAnswerMs: 'asc' }],
        take: 10,
        include: { participant: { select: { displayName: true, isGuest: true } } },
      }),
    ]);
    return {
      id: s.id,
      pin: s.pin,
      title: s.quiz.title,
      mode: s.quiz.mode,
      status: effectiveStatus(s, now),
      version: s.version,
      questionCloseAt: s.questionCloseAt,
      question: question ? toQuestionView(question) : null,
      answerCounts: Object.fromEntries(counts.map((c) => [c.option, c._count._all])),
      connectedCalls: connected,
      leaderboard: top.map((p, i) => ({
        rank: i + 1,
        participantId: p.participantId,
        name: p.participant.displayName ?? (p.participant.isGuest ? 'אורח' : null),
        score: p.score,
      })),
    };
  }
}
