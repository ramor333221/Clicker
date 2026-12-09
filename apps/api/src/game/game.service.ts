import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { GameAction } from '@klikerim/contracts';
import {
  closeQuestion,
  DomainError,
  effectiveStatus,
  endGame,
  generatePin,
  openNextQuestion,
  openQuestionAt,
  replayScores,
  type LoggedEvent,
  pauseGame,
  resumeGame,
  revealAnswer,
  voidQuestion,
  type QuestionRef,
  type Transition,
} from '@klikerim/domain';
import { Prisma, type GameSession } from '@prisma/client';
import { randomInt } from 'node:crypto';
import { formatPhone } from '../participants/format-phone';
import { PhoneCrypto } from '../participants/phone-crypto';

export { formatPhone };
import { PrismaService } from '../prisma/prisma.service';
import { toQuestionView } from './game-view';

type Db = Prisma.TransactionClient;

/** Host-side game control. Every method checks that the game belongs to the host. */
@Injectable()
export class GameService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneCrypto,
  ) {}

  /** Starts a game in the lobby with a fresh PIN; retries if the PIN is taken by an active game. */
  async startGame(hostId: string, quizId: string): Promise<GameSession> {
    const quiz = await this.prisma.quiz.findFirst({
      where: { id: quizId, hostId },
      include: { _count: { select: { questions: true } } },
    });
    if (!quiz) throw new NotFoundException('Quiz not found');
    if (quiz._count.questions === 0) throw new BadRequestException('The quiz has no questions');

    for (let attempt = 0; attempt < 8; attempt++) {
      const pin = generatePin(() => randomInt(0, 1_000_000) / 1_000_000);
      try {
        return await this.prisma.$transaction(async (db) => {
          const s = await db.gameSession.create({ data: { quizId, pin } });
          await db.domainEvent.create({
            data: { sessionId: s.id, type: 'GAME_STARTED', payload: { quizId, hostId } },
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
    hostId: string,
    sessionId: string,
    { action, version, position }: GameAction,
    now: Date = new Date(),
  ): Promise<GameSession> {
    return this.prisma.$transaction(async (db) => {
      const s = await this.owned(db, hostId, sessionId);
      if (s.version !== version) {
        throw new ConflictException({ message: 'Game changed', version: s.version });
      }

      let t: Transition;
      try {
        t = await this.transition(db, s, action, now, position);
      } catch (e) {
        if (e instanceof DomainError) {
          throw new UnprocessableEntityException({ code: e.code, message: e.message });
        }
        throw e;
      }

      const updated = await db.gameSession.updateMany({
        where: { id: sessionId, version },
        data: { ...t.patch, version: { increment: 1 } },
      });
      if (updated.count !== 1) throw new ConflictException({ message: 'Game changed' });

      // Resume from question N: a voided question can be played again. Its voided answers go
      // (the audit log keeps them) and every caller gets a fresh clock for it.
      if (t.event.type === 'QUESTION_OPENED' && t.event.chosen) {
        await db.answer.deleteMany({
          where: { sessionId, questionId: t.event.questionId, voided: true },
        });
        await db.callState.updateMany({
          where: { sessionId, questionId: t.event.questionId },
          data: { questionHeardAt: null },
        });
      }

      // Void: the question's answers stop counting and every score is recomputed from the answers.
      if (t.event.type === 'QUESTION_VOIDED') {
        await db.answer.updateMany({
          where: { sessionId, questionId: t.event.questionId },
          data: { voided: true },
        });
        await recomputeScores(db, sessionId);
      }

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
          payload: { ...t.event, hostId } as unknown as Prisma.InputJsonValue,
        },
      });
      await db.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
      return db.gameSession.findUniqueOrThrow({ where: { id: sessionId } });
    });
  }

  private async transition(
    db: Db,
    s: GameSession,
    action: GameAction['action'],
    now: Date,
    position: number | undefined,
  ): Promise<Transition> {
    switch (action) {
      case 'OPEN_NEXT':
      case 'OPEN_AT': {
        const qs = await db.question.findMany({ where: { quizId: s.quizId } });
        const refs: QuestionRef[] = qs.map((q) => toQuestionView(q));
        return action === 'OPEN_AT'
          ? openQuestionAt(s, refs, position ?? 0, now)
          : openNextQuestion(s, refs, now);
      }
      case 'CLOSE':
        // Also valid after the close time has passed: it then just records the close.
        return closeQuestion(s, now);
      case 'REVEAL':
        return revealAnswer(s, now);
      case 'VOID':
        return voidQuestion(s, now);
      case 'PAUSE':
        return pauseGame(s, now);
      case 'RESUME':
        return resumeGame(s, now);
      case 'END':
        return endGame(s, now);
    }
  }

  /** The host's games, newest first: running games for live control, ended ones for history. */
  async list(hostId: string) {
    const games = await this.prisma.gameSession.findMany({
      where: { quiz: { hostId } },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        quiz: { select: { title: true, mode: true } },
        _count: { select: { participants: true } },
      },
    });
    return games.map((g) => ({
      id: g.id,
      title: g.quiz.title,
      mode: g.quiz.mode,
      pin: g.status === 'ENDED' ? null : g.pin,
      status: g.status,
      participants: g._count.participants,
      createdAt: g.createdAt,
      endedAt: g.endedAt,
    }));
  }

  /** Live state for the dashboard and the projector. */
  async snapshot(hostId: string, sessionId: string, now: Date = new Date()) {
    await this.owned(this.prisma, hostId, sessionId);
    return this.snapshotById(sessionId, now);
  }

  /** The snapshot without an ownership check: callers must have checked it already. */
  async snapshotById(sessionId: string, now: Date = new Date()) {
    const s = await this.prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId } });
    const quiz = await this.prisma.quiz.findUniqueOrThrow({
      where: { id: s.quizId },
      select: { title: true, mode: true, _count: { select: { questions: true } } },
    });
    const q = s.currentQuestionId
      ? await this.prisma.question.findUnique({ where: { id: s.currentQuestionId } })
      : null;

    const [counts, connected, joined, top, recent] = await Promise.all([
      q
        ? this.prisma.answer.groupBy({
            by: ['option'],
            where: { sessionId, questionId: q.id, voided: false },
            _count: { _all: true },
          })
        : Promise.resolve([]),
      this.prisma.callState.count({ where: { sessionId, endedAt: null } }),
      this.prisma.sessionParticipant.count({ where: { sessionId } }),
      this.prisma.sessionParticipant.findMany({
        where: { sessionId },
        orderBy: [{ score: 'desc' }, { totalAnswerMs: 'asc' }],
        take: 10,
        include: { participant: true },
      }),
      this.prisma.sessionParticipant.findMany({
        where: { sessionId },
        orderBy: { joinedAt: 'desc' },
        take: 8,
        include: { participant: true },
      }),
    ]);

    const answerCounts: Record<string, number> = {};
    let answered = 0;
    for (const c of counts) {
      answerCounts[String(c.option)] = c._count._all;
      answered += c._count._all;
    }

    return {
      id: s.id,
      pin: s.pin,
      title: quiz.title,
      mode: quiz.mode,
      status: effectiveStatus(s, now),
      version: s.version,
      answerRevealed: s.answerRevealed,
      questionCount: quiz._count.questions,
      question: q ? toQuestionView(q) : null,
      questionOpenedAt: s.questionOpenedAt,
      questionCloseAt: s.questionCloseAt,
      /** Lets the browser correct its clock for the countdown. */
      serverNow: now,
      answerCounts,
      answered,
      connectedCalls: connected,
      participants: joined,
      leaderboard: top.map((p, i) => ({
        rank: i + 1,
        participantId: p.participantId,
        name: this.displayName(p.participant),
        score: p.score,
        /** The host can play this caller's recorded name. */
        hasRecording: p.participant.nameAudioPath !== null,
      })),
      recentJoins: recent.map((p) => this.displayName(p.participant)),
    };
  }

  /**
   * Score integrity: every caller's saved total, compared with a fresh sum of their answers and
   * with a replay of the game's audit log. All three must agree.
   */
  async integrity(hostId: string, sessionId: string) {
    await this.owned(this.prisma, hostId, sessionId);
    const [saved, sums, events] = await Promise.all([
      this.prisma.sessionParticipant.findMany({
        where: { sessionId },
        include: { participant: true },
      }),
      this.prisma.$queryRaw<{ participant_id: string; score: bigint | null; ms: bigint | null }[]>`
        SELECT participant_id,
               SUM(points) FILTER (WHERE NOT voided) AS score,
               SUM(answer_ms) FILTER (WHERE NOT voided) AS ms
        FROM answers WHERE session_id = ${sessionId}::uuid
        GROUP BY participant_id`,
      this.prisma.domainEvent.findMany({
        where: { sessionId },
        orderBy: { id: 'asc' },
        select: { type: true, payload: true },
      }),
    ]);
    const fromAnswers = new Map(
      sums.map((r) => [
        r.participant_id,
        { score: Number(r.score ?? 0), totalAnswerMs: Number(r.ms ?? 0) },
      ]),
    );
    const fromLog = replayScores(
      events.map((e) => ({ ...(e.payload as object), type: e.type }) as LoggedEvent),
    );
    const zero = { score: 0, totalAnswerMs: 0 };
    const same = (a: typeof zero, b: typeof zero) =>
      a.score === b.score && a.totalAnswerMs === b.totalAnswerMs;

    const mismatches = saved
      .map((sp) => ({
        participantId: sp.participantId,
        name: this.displayName(sp.participant),
        saved: { score: sp.score, totalAnswerMs: sp.totalAnswerMs },
        answers: fromAnswers.get(sp.participantId) ?? zero,
        log: fromLog.get(sp.participantId) ?? zero,
      }))
      .filter((r) => !same(r.saved, r.answers) || !same(r.answers, r.log));
    return {
      checkedAt: new Date(),
      participants: saved.length,
      ok: mismatches.length === 0,
      mismatches,
    };
  }

  /** Rewrites every saved total from the answers table, then checks again. */
  async repairScores(hostId: string, sessionId: string) {
    await this.owned(this.prisma, hostId, sessionId);
    const before = await this.integrity(hostId, sessionId);
    await this.prisma.$transaction(async (db) => {
      await recomputeScores(db, sessionId);
      await db.domainEvent.create({
        data: {
          sessionId,
          type: 'SCORES_REPAIRED',
          payload: { hostId, mismatches: before.mismatches.length },
        },
      });
      await db.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
    });
    return this.integrity(hostId, sessionId);
  }

  /** Per-question results of a game, for history. */
  async results(hostId: string, sessionId: string) {
    const s = await this.owned(this.prisma, hostId, sessionId);
    const [questions, stats] = await Promise.all([
      this.prisma.question.findMany({ where: { quizId: s.quizId }, orderBy: { position: 'asc' } }),
      this.prisma.answer.groupBy({
        by: ['questionId', 'option', 'voided'],
        where: { sessionId },
        _count: { _all: true },
        _avg: { answerMs: true },
      }),
    ]);
    return questions.map((q) => {
      const mine = stats.filter((x) => x.questionId === q.id);
      const counts: Record<string, number> = {};
      for (const x of mine.filter((m) => !m.voided)) counts[String(x.option)] = x._count._all;
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      const ms = mine.filter((m) => !m.voided);
      const avgMs = total
        ? Math.round(ms.reduce((a, m) => a + (m._avg.answerMs ?? 0) * m._count._all, 0) / total)
        : null;
      return {
        ...toQuestionView(q),
        counts,
        total,
        avgAnswerMs: avgMs,
        voided: mine.some((m) => m.voided),
      };
    });
  }

  /** Name the host typed, else the caller's number (projector and host only), else "guest". */
  private displayName(p: {
    displayName: string | null;
    phoneEnc: string | null;
    isGuest: boolean;
    forgottenAt: Date | null;
  }) {
    if (p.forgottenAt) return 'משתתף שנמחק';
    if (p.displayName) return p.displayName;
    if (p.phoneEnc) {
      try {
        return formatPhone(this.phones.decrypt(p.phoneEnc));
      } catch {
        return 'מתקשר';
      }
    }
    return 'אורח';
  }

  private async owned(db: Db | PrismaService, hostId: string, sessionId: string) {
    const s = await db.gameSession.findFirst({ where: { id: sessionId, quiz: { hostId } } });
    if (!s) throw new NotFoundException('Game not found');
    return s;
  }
}

/**
 * Rebuilds every score of a game from its answers (voided answers count 0). Used after a void,
 * and by the integrity check: the answers table is the record, the totals are derived from it.
 */
export async function recomputeScores(db: Db, sessionId: string): Promise<void> {
  await db.$executeRaw`
    UPDATE session_participants sp
    SET score = COALESCE(t.score, 0), total_answer_ms = COALESCE(t.ms, 0)
    FROM (
      SELECT p.participant_id,
             SUM(a.points) FILTER (WHERE NOT a.voided) AS score,
             SUM(a.answer_ms) FILTER (WHERE NOT a.voided) AS ms
      FROM session_participants p
      LEFT JOIN answers a ON a.session_id = p.session_id AND a.participant_id = p.participant_id
      WHERE p.session_id = ${sessionId}::uuid
      GROUP BY p.participant_id
    ) t
    WHERE sp.session_id = ${sessionId}::uuid AND sp.participant_id = t.participant_id`;
}
