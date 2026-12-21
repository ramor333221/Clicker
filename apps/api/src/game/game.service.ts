import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { TRIAL_MINUTES, type GameAction } from '@klikerim/contracts';
import {
  closeQuestion,
  DomainError,
  effectiveStatus,
  endGame,
  generatePin,
  openNextQuestion,
  openQuestionAt,
  replayScores,
  scoreAnswer,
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
import { ownedBy, type Actor } from '../auth/actor';
import { MailerService } from '../notify/mailer.service';
import { formatPhone } from '../participants/format-phone';
import { nameFor } from '../participants/callers.service';
import { PhoneCrypto } from '../participants/phone-crypto';

export { formatPhone };
import { PrismaService } from '../prisma/prisma.service';
import { assertPlayable, pinToShow } from './approval';
import { endOverdueTrials, keptWhere, trialOver, trialsKeptSince } from './trial';
import { inGameOrder } from './game-view';

/** Matches no question: used when no question is current. */
const NO_QUESTION = '00000000-0000-0000-0000-000000000000';

type Db = Prisma.TransactionClient;

/**
 * Host-side game control. Every method checks that the game belongs to the host (the admin may
 * control every game). A game opened by a host who is not the admin waits for the admin's approval.
 */
/** The host who runs a game: names on its screens come from their list (the admin sees all). */
interface Runner {
  hostId: string;
  isAdmin: boolean;
}

const listsFor = (r: Runner) => ({
  where: r.isAdmin ? {} : { hostId: r.hostId },
  orderBy: { createdAt: 'desc' as const },
});

@Injectable()
export class GameService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneCrypto,
    private readonly mailer: MailerService,
  ) {}

  /**
   * Starts a game in the lobby with a fresh PIN; retries if the PIN is taken by an active game.
   * The admin's games are approved at once; others wait for the admin. A trial needs no approval:
   * it takes the place of the host's earlier trial, and is refused once the quiz is approved.
   */
  async startGame(actor: Actor, quizId: string, trial = false): Promise<GameSession> {
    const hostId = actor.hostId;
    const quiz = await this.prisma.quiz.findFirst({
      where: { id: quizId, ...ownedBy(actor) },
      include: { _count: { select: { questions: true } } },
    });
    // Starting over: a quiz the admin approved within the last 30 days opens again at once, until
    // the same date, so a host whose game broke need not wait for the admin again.
    const now = new Date();
    const earlier = actor.isAdmin
      ? null
      : await this.prisma.gameSession.findFirst({
          where: { quizId, approval: 'APPROVED', approvedUntil: { gt: now } },
          orderBy: { approvedUntil: 'desc' },
          select: { approvedUntil: true },
        });
    const approval = actor.isAdmin || earlier || trial ? 'APPROVED' : 'PENDING';
    const approvedUntil = trial ? null : (earlier?.approvedUntil ?? null);
    const trialUntil = trial ? new Date(now.getTime() + TRIAL_MINUTES * 60_000) : null;
    if (!quiz) throw new NotFoundException('Quiz not found');
    if (quiz._count.questions === 0) throw new BadRequestException('The quiz has no questions');
    if (trial && earlier) {
      throw new ConflictException({
        code: 'ALREADY_APPROVED',
        message: 'This quiz is approved; open the real game',
      });
    }
    await endOverdueTrials(this.prisma, now);
    const setup = trial ? await this.trialSetup(quizId) : {};

    for (let attempt = 0; attempt < 8; attempt++) {
      const pin = generatePin(() => randomInt(0, 1_000_000) / 1_000_000);
      try {
        const s = await this.prisma.$transaction(async (db) => {
          if (trial) {
            // One trial at a time for each host; the lock keeps a double click from opening two.
            await db.$queryRaw`SELECT id FROM hosts WHERE id = ${quiz.hostId}::uuid FOR UPDATE`;
            await db.gameSession.updateMany({
              where: {
                trialUntil: { not: null },
                status: { not: 'ENDED' },
                quiz: { hostId: quiz.hostId },
              },
              data: { status: 'ENDED', endedAt: now, version: { increment: 1 } },
            });
          }
          const s = await db.gameSession.create({
            data: { quizId, pin, approval, approvedUntil, trialUntil, ...setup },
          });
          await db.domainEvent.create({
            data: {
              sessionId: s.id,
              type: trial ? 'TRIAL_STARTED' : 'GAME_STARTED',
              payload: { quizId, hostId, approval },
            },
          });
          return s;
        });
        if (approval === 'PENDING') {
          const who = actor.name ?? actor.email;
          await this.mailer.notifyAdmin(`Clicker: ${who} מבקש/ת לפתוח משחק`, [
            `${who} (${actor.email}) מבקש/ת לפתוח את המשחק "${quiz.title}".`,
          ]);
        }
        return s;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue;
        throw e;
      }
    }
    throw new ConflictException('Could not allocate a free PIN');
  }

  /**
   * What a trial takes over: the question order and the screen's language the host set in the game
   * that waits for approval, or else in the last trial.
   */
  private async trialSetup(quizId: string) {
    const select = { questionOrder: true, screenLang: true };
    const orderBy = { createdAt: 'desc' as const };
    const from =
      (await this.prisma.gameSession.findFirst({
        where: { quizId, trialUntil: null, status: { not: 'ENDED' } },
        orderBy,
        select,
      })) ??
      (await this.prisma.gameSession.findFirst({
        where: { quizId, trialUntil: { not: null } },
        orderBy,
        select,
      }));
    return from ?? {};
  }

  /**
   * Applies a host action. The update only succeeds if the game is still at the version the host
   * saw, so two dashboard tabs cannot advance the same game twice.
   */
  async act(
    actor: Actor,
    sessionId: string,
    { action, version, position }: GameAction,
    now: Date = new Date(),
  ): Promise<GameSession> {
    // Outside the transaction, so it is written down even though the action is then refused.
    await this.owned(this.prisma, actor, sessionId, now);
    return this.prisma.$transaction(async (db) => {
      const s = await this.owned(db, actor, sessionId, now);
      if (s.version !== version) {
        throw new ConflictException({ message: 'Game changed', version: s.version });
      }
      // Ending is always allowed: it is how a host withdraws a game that waits or ran out.
      if (action !== 'END') assertPlayable(s, now);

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
        data: {
          ...t.patch,
          // A new question takes the projector back from the standings to the game.
          ...(action === 'OPEN_NEXT' || action === 'OPEN_AT'
            ? { screenBoard: 'NONE' as const }
            : {}),
          // So does opening a question or ending: the part's divider leaves the projector.
          ...(action === 'OPEN_NEXT' || action === 'OPEN_AT' || action === 'END'
            ? { partScreen: null, partScreenUntil: null }
            : {}),
          version: { increment: 1 },
        },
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
          payload: { ...t.event, hostId: actor.hostId } as unknown as Prisma.InputJsonValue,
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
        const refs: QuestionRef[] = inGameOrder(qs, s.questionOrder);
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
  async list(actor: Actor) {
    const now = new Date();
    await endOverdueTrials(this.prisma, now);
    const games = await this.prisma.gameSession.findMany({
      where: { quiz: ownedBy(actor), ...keptWhere(now) },
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: {
        quiz: {
          select: {
            title: true,
            mode: true,
            hostId: true,
            host: { select: { email: true, name: true } },
          },
        },
        _count: { select: { participants: true } },
      },
    });
    return games.map((g) => ({
      id: g.id,
      title: g.quiz.title,
      mode: g.quiz.mode,
      pin: g.status === 'ENDED' ? null : pinToShow(g, now),
      status: g.status,
      participants: g._count.participants,
      createdAt: g.createdAt,
      endedAt: g.endedAt,
      approval: g.approval,
      approvedUntil: g.approvedUntil,
      trialUntil: g.trialUntil,
      /** Whose game it is; shown to the admin for other hosts' games. */
      owner: g.quiz.hostId === actor.hostId ? null : (g.quiz.host.name ?? g.quiz.host.email),
    }));
  }

  /** Live state for the dashboard and the projector. */
  async snapshot(actor: Actor, sessionId: string, now: Date = new Date()) {
    await this.owned(this.prisma, actor, sessionId);
    return this.snapshotById(sessionId, now);
  }

  /** The snapshot without an ownership check: callers must have checked it already. */
  async snapshotById(sessionId: string, now: Date = new Date()) {
    let s = await this.prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId } });
    if (s.status !== 'ENDED' && trialOver(s, now)) {
      await endOverdueTrials(this.prisma, now);
      s = await this.prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId } });
    }
    const quiz = await this.prisma.quiz.findUniqueOrThrow({
      where: { id: s.quizId },
      select: {
        hostId: true,
        host: { select: { role: true } },
        title: true,
        mode: true,
        finalMessage: true,
        _count: { select: { questions: true } },
      },
    });
    // Names come from the list of the host who runs the game.
    const names: Runner = { hostId: quiz.hostId, isAdmin: quiz.host.role === 'ADMIN' };
    const lists = listsFor(names);
    const who = { include: { lists } };
    const ordered = inGameOrder(
      await this.prisma.question.findMany({ where: { quizId: s.quizId } }),
      s.questionOrder,
    );
    const q = s.currentQuestionId
      ? (ordered.find((x) => x.id === s.currentQuestionId) ?? null)
      : null;
    // Where each part starts in this game's order: lets the host skip to the next part.
    const parts = ordered.flatMap((x) =>
      x.inPart?.first
        ? [
            {
              number: x.inPart.number,
              title: x.inPart.title,
              theme: x.inPart.theme,
              position: x.position,
            },
          ]
        : [],
    );

    // Callers on the line right now: the waiting room and the "joined" names show only them.
    const onCall = { participant: { callStates: { some: { sessionId, endedAt: null } } } };
    const [counts, connected, joined, top, recent, lobby, answers, quickest, onLine] =
      await Promise.all([
        q
          ? this.prisma.answer.groupBy({
              by: ['option'],
              where: { sessionId, questionId: q.id, voided: false },
              _count: { _all: true },
            })
          : Promise.resolve([]),
        this.prisma.sessionParticipant.count({ where: { sessionId, ...onCall } }),
        this.prisma.sessionParticipant.count({ where: { sessionId } }),
        // The top 10, or everyone when the host put the whole table on the screen.
        this.prisma.sessionParticipant.findMany({
          where: { sessionId },
          orderBy: [{ score: 'desc' }, { totalAnswerMs: 'asc' }],
          take: s.screenBoard === 'ALL' ? 1000 : 10,
          include: {
            participant: { include: { lists, callStates: { where: { sessionId }, take: 1 } } },
          },
        }),
        this.prisma.sessionParticipant.findMany({
          where: { sessionId, ...onCall },
          orderBy: { joinedAt: 'desc' },
          take: 8,
          include: { participant: who },
        }),
        // The waiting room lists who is on the line, and players the host added who have not
        // called yet (only before the first question). Callers who hung up drop off.
        s.status === 'LOBBY'
          ? this.prisma.sessionParticipant.findMany({
              where: {
                sessionId,
                OR: [onCall, { participant: { callStates: { none: { sessionId } } } }],
              },
              orderBy: { joinedAt: 'asc' },
              take: 300,
              include: {
                participant: {
                  include: {
                    callStates: { where: { sessionId, endedAt: null }, take: 1 },
                    lists,
                  },
                },
              },
            })
          : Promise.resolve([]),
        // Who just answered the current question, for the projector's side feed.
        q
          ? this.prisma.answer.findMany({
              where: { sessionId, questionId: q.id, voided: false },
              orderBy: { answeredAt: 'desc' },
              take: 8,
              include: { participant: who },
            })
          : Promise.resolve([]),
        // The quickest on this question: among the right answers when there is one.
        q
          ? this.prisma.answer.findMany({
              where: {
                sessionId,
                questionId: q.id,
                voided: false,
                ...(quiz.mode === 'QUIZ' && q.correctOption !== null
                  ? { option: q.correctOption }
                  : {}),
              },
              orderBy: { answerMs: 'asc' },
              take: 3,
              include: { participant: who },
            })
          : Promise.resolve([]),
        // Everyone on the line now, for the host's player list (quick renames). The waiting
        // room has its own list.
        s.status !== 'LOBBY' && s.status !== 'ENDED'
          ? this.prisma.sessionParticipant.findMany({
              where: { sessionId, ...onCall },
              orderBy: { joinedAt: 'asc' },
              take: 500,
              include: {
                participant: {
                  include: {
                    lists,
                    // Their answer to the current question, if any.
                    answers: {
                      where: { sessionId, questionId: q?.id ?? NO_QUESTION, voided: false },
                      select: { option: true },
                      take: 1,
                    },
                  },
                },
              },
            })
          : Promise.resolve([]),
      ]);

    const recorded = (p: { nameAudioPath: string | null; callStates: unknown[] }) =>
      p.nameAudioPath !== null && (names.isAdmin || p.callStates.length > 0);

    /** The newest joins and answers, newest first: names pop up on the side of the projector. */
    const activity = [
      ...recent.map((p) => ({
        id: `j-${p.participantId}`,
        kind: 'join' as const,
        name: this.displayName(p.participant, names),
        at: p.joinedAt,
      })),
      ...answers.map((a) => ({
        id: `a-${a.id}`,
        kind: 'answer' as const,
        name: this.displayName(a.participant, names),
        at: a.answeredAt,
      })),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, 8);

    const answerCounts: Record<string, number> = {};
    let answered = 0;
    for (const c of counts) {
      answerCounts[String(c.option)] = c._count._all;
      answered += c._count._all;
    }

    return {
      id: s.id,
      /** null until the admin approves the game: the dashboard shows ******. */
      pin: pinToShow(s, now),
      title: quiz.title,
      mode: quiz.mode,
      status: effectiveStatus(s, now),
      /** In a break: what it interrupted, and since when. An open question's clock stands still. */
      pausedFrom: s.pausedFrom,
      pausedAt: s.pausedAt,
      version: s.version,
      answerRevealed: s.answerRevealed,
      screenBoard: s.screenBoard,
      screenLang: s.screenLang === 'en' ? ('en' as const) : ('he' as const),
      approval: s.approval,
      approvedUntil: s.approvedUntil,
      /** Set on a trial game: when it ends by itself. */
      trialUntil: s.trialUntil,
      quizId: s.quizId,
      questionCount: quiz._count.questions,
      question: q,
      parts,
      /** The part divider the host put on the projector, while it is up. */
      partScreen:
        s.partScreen !== null && (!s.partScreenUntil || s.partScreenUntil > now)
          ? (() => {
              const p = parts.find((x) => x.number === s.partScreen);
              return p ? { ...p, until: s.partScreenUntil } : null;
            })()
          : null,
      /** Shown on the projector at the end; sent only then. */
      finalMessage: effectiveStatus(s, now) === 'ENDED' ? quiz.finalMessage : null,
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
        name: this.displayName(p.participant, names),
        score: p.score,
        /** The host can play this caller's recorded name (not of a number they only typed in). */
        hasRecording: recorded(p.participant),
      })),
      recentJoins: recent.map((p) => this.displayName(p.participant, names)),
      activity,
      fastest: quickest.map((a) => ({
        participantId: a.participantId,
        name: this.displayName(a.participant, names),
        ms: a.answerMs,
      })),
      players: onLine.map((p) => ({
        participantId: p.participantId,
        name: this.displayName(p.participant, names),
        score: p.score,
        hasRecording: p.participant.nameAudioPath !== null,
        /** Whether they answered the current question, and (in a quiz) whether they were right. */
        answered: p.participant.answers.length > 0,
        correct:
          p.participant.answers.length > 0 && quiz.mode === 'QUIZ' && q?.correctOption != null
            ? p.participant.answers[0]!.option === q.correctOption
            : null,
      })),
      lobby: lobby.map((p) => ({
        participantId: p.participantId,
        /** False for a player the host added who has not called yet. */
        onCall: p.participant.callStates.length > 0,
        name: this.displayName(p.participant, names),
        hasRecording: recorded(p.participant),
        joinedAt: p.joinedAt,
      })),
    };
  }

  /**
   * Score integrity: every caller's saved total, compared with a fresh sum of their answers and
   * with a replay of the game's audit log. All three must agree.
   */
  async integrity(actor: Actor, sessionId: string) {
    const game = await this.owned(this.prisma, actor, sessionId);
    const { hostId, host } = await this.prisma.quiz.findUniqueOrThrow({
      where: { id: game.quizId },
      select: { hostId: true, host: { select: { role: true } } },
    });
    const names: Runner = { hostId, isAdmin: host.role === 'ADMIN' };
    const [saved, sums, events] = await Promise.all([
      this.prisma.sessionParticipant.findMany({
        where: { sessionId },
        include: { participant: { include: { lists: listsFor(names) } } },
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
        name: this.displayName(sp.participant, names),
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
  async repairScores(actor: Actor, sessionId: string) {
    await this.owned(this.prisma, actor, sessionId);
    const before = await this.integrity(actor, sessionId);
    await this.prisma.$transaction(async (db) => {
      await recomputeScores(db, sessionId);
      await db.domainEvent.create({
        data: {
          sessionId,
          type: 'SCORES_REPAIRED',
          payload: { hostId: actor.hostId, mismatches: before.mismatches.length },
        },
      });
      await db.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
    });
    return this.integrity(actor, sessionId);
  }

  /** Per-question results of a game, for history. */
  async results(actor: Actor, sessionId: string) {
    const s = await this.owned(this.prisma, actor, sessionId);
    const [questions, stats] = await Promise.all([
      this.prisma.question.findMany({ where: { quizId: s.quizId } }),
      this.prisma.answer.groupBy({
        by: ['questionId', 'option', 'voided'],
        where: { sessionId },
        _count: { _all: true },
        _avg: { answerMs: true },
      }),
    ]);
    return inGameOrder(questions, s.questionOrder).map((q) => {
      const mine = stats.filter((x) => x.questionId === q.id);
      const counts: Record<string, number> = {};
      for (const x of mine.filter((m) => !m.voided)) counts[String(x.option)] = x._count._all;
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      const ms = mine.filter((m) => !m.voided);
      const avgMs = total
        ? Math.round(ms.reduce((a, m) => a + (m._avg.answerMs ?? 0) * m._count._all, 0) / total)
        : null;
      return {
        ...q,
        counts,
        total,
        avgAnswerMs: avgMs,
        voided: mine.some((m) => m.voided),
      };
    });
  }

  /** Name the host typed, else the caller's number (projector and host only), else "guest". */
  private displayName(
    p: {
      displayName: string | null;
      lists: { hostId: string; displayName: string | null }[];
      phoneEnc: string | null;
      isGuest: boolean;
      forgottenAt: Date | null;
    },
    runner: Runner,
  ) {
    if (p.forgottenAt) return 'משתתף שנמחק';
    const name = nameFor(p, runner.hostId, runner.isAdmin);
    if (name) return name;
    if (p.phoneEnc) {
      try {
        return formatPhone(this.phones.decrypt(p.phoneEnc));
      } catch {
        return 'מתקשר';
      }
    }
    return 'אורח';
  }

  /** What the projector shows over the game; the screens update at once. */
  async setBoard(actor: Actor, sessionId: string, board: 'NONE' | 'TOP10' | 'ALL'): Promise<void> {
    await this.owned(this.prisma, actor, sessionId);
    await this.prisma.gameSession.update({
      where: { id: sessionId },
      data: { screenBoard: board },
    });
    await this.prisma.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
  }

  /**
   * Puts a part's divider on the projector, for a number of seconds or until hidden; null hides
   * it. Opening the next question hides it too.
   */
  async setPartScreen(
    actor: Actor,
    sessionId: string,
    part: number | null,
    seconds: number | null,
    now: Date = new Date(),
  ): Promise<void> {
    const s = await this.owned(this.prisma, actor, sessionId);
    if (s.status === 'ENDED') throw new ConflictException('The game has ended');
    if (part !== null) {
      const qs = await this.prisma.question.findMany({ where: { quizId: s.quizId } });
      const exists = inGameOrder(qs, s.questionOrder).some(
        (q) => q.inPart?.first && q.inPart.number === part,
      );
      if (!exists) throw new NotFoundException('There is no such part in this game');
    }
    await this.prisma.gameSession.update({
      where: { id: sessionId },
      data: {
        partScreen: part,
        partScreenUntil:
          part !== null && seconds !== null ? new Date(now.getTime() + seconds * 1000) : null,
      },
    });
    await this.prisma.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
  }

  /** The projector's language; the screens switch at once. */
  async setScreenLang(actor: Actor, sessionId: string, lang: 'he' | 'en'): Promise<void> {
    await this.owned(this.prisma, actor, sessionId);
    await this.prisma.gameSession.update({ where: { id: sessionId }, data: { screenLang: lang } });
    await this.prisma.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
  }

  /**
   * Fixes the right answer of a question during the game: the quiz keeps the new answer, every
   * answer to the question in this game is scored again (speed points included) and the
   * standings update at once. Logged, so the integrity check replays it.
   */
  async setCorrectOption(actor: Actor, sessionId: string, questionId: string, option: number) {
    const s = await this.owned(this.prisma, actor, sessionId);
    if (s.status === 'LOBBY' || s.status === 'ENDED') {
      throw new ConflictException('The right answer can be changed only during the game');
    }
    const quiz = await this.prisma.quiz.findUniqueOrThrow({
      where: { id: s.quizId },
      select: { mode: true },
    });
    const q = await this.prisma.question.findFirst({ where: { id: questionId, quizId: s.quizId } });
    if (!q) throw new NotFoundException('Question not found');
    if (quiz.mode !== 'QUIZ' || q.correctOption === null) {
      throw new BadRequestException('A survey question has no right answer');
    }
    const options = Array.isArray(q.options) ? q.options.length : 0;
    if (option > options) throw new BadRequestException('No such answer');

    await this.prisma.$transaction(async (db) => {
      await db.question.update({ where: { id: q.id }, data: { correctOption: option } });
      const answers = await db.answer.findMany({ where: { sessionId, questionId: q.id } });
      const points: Record<string, number> = {};
      for (const a of answers) {
        const p = q.practice
          ? 0
          : scoreAnswer({
              correct: a.option === option,
              answerMs: a.answerMs,
              limitMs: q.timeLimitSec * 1_000,
            });
        points[a.participantId] = p;
        if (p !== a.points) await db.answer.update({ where: { id: a.id }, data: { points: p } });
      }
      await db.domainEvent.create({
        data: {
          sessionId,
          type: 'ANSWERS_REGRADED',
          payload: {
            hostId: actor.hostId,
            questionId: q.id,
            from: q.correctOption,
            option,
            points,
          },
        },
      });
      await recomputeScores(db, sessionId);
      await db.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
    });
  }

  /** The game's questions in play order, for the host to arrange before the game starts. */
  async questionOrder(actor: Actor, sessionId: string) {
    const s = await this.owned(this.prisma, actor, sessionId);
    const qs = await this.prisma.question.findMany({ where: { quizId: s.quizId } });
    const inQuiz = new Map(qs.map((q) => [q.id, q.position]));
    return {
      editable: s.status === 'LOBBY',
      questions: inGameOrder(qs, s.questionOrder).map((q) => ({
        id: q.id,
        position: q.position,
        quizPosition: inQuiz.get(q.id)!,
        text: q.text,
        practice: q.practice === true,
        survey: q.correctOption === null,
        part: q.part ?? null,
      })),
    };
  }

  /**
   * Sets this game's question order (the quiz is not changed). Only in the waiting room, before
   * the first question; the practice question, if any, stays first.
   */
  async setQuestionOrder(actor: Actor, sessionId: string, order: string[]) {
    const s = await this.owned(this.prisma, actor, sessionId);
    if (s.status !== 'LOBBY') {
      throw new ConflictException('The order can be changed only before the game starts');
    }
    const qs = await this.prisma.question.findMany({ where: { quizId: s.quizId } });
    const ids = new Set(qs.map((q) => q.id));
    if (
      order.length !== qs.length ||
      new Set(order).size !== order.length ||
      !order.every((id) => ids.has(id))
    ) {
      throw new BadRequestException('The order must list every question of the quiz once');
    }
    const practice = qs.find((q) => q.practice);
    if (practice && order[0] !== practice.id) {
      throw new BadRequestException('The practice question stays first');
    }
    await this.prisma.gameSession.update({
      where: { id: sessionId },
      data: { questionOrder: order },
    });
    await this.prisma.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
    return this.questionOrder(actor, sessionId);
  }

  /** The host's game. A trial whose minutes are over is ended first; after a day it is gone. */
  private async owned(
    db: Db | PrismaService,
    actor: Actor,
    sessionId: string,
    now: Date = new Date(),
  ) {
    const find = () => db.gameSession.findFirst({ where: { id: sessionId, quiz: ownedBy(actor) } });
    let s = await find();
    if (s && s.status !== 'ENDED' && trialOver(s, now)) {
      await endOverdueTrials(db, now);
      s = await find();
    }
    if (!s || (s.trialUntil && s.trialUntil <= trialsKeptSince(now))) {
      throw new NotFoundException('Game not found');
    }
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
