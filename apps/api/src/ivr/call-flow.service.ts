import { Inject, Injectable } from '@nestjs/common';
import {
  decideNext,
  prompts as he,
  type CallContext,
  type CallSnapshot,
  type Decision,
  type Effect,
  type GameView,
} from '@klikerim/domain';
import {
  DEFAULT_RENDER_OPTIONS,
  DEFAULT_SOUNDS,
  recordingPath,
  renderPrompt,
  type RenderOptions,
  type YemotRequest,
} from '@klikerim/yemot';
import { Prisma, type CallState } from '@prisma/client';
import { createHash } from 'node:crypto';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { playableWhere } from '../game/approval';
import { loadGameView } from '../game/game-view';
import { trialFull } from '../game/trial';
import { PhoneCrypto } from '../participants/phone-crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SystemService } from '../system/system.service';

type Db = Prisma.TransactionClient;

/**
 * One Yemot request = one transaction:
 * lock the call's row -> detect retries -> load the game -> decide (pure) -> apply effects
 * -> save the new call state and audit events -> reply.
 */
@Injectable()
export class CallFlowService {
  /**
   * After a playback-only reply, Yemot calls back with the same values once playback ends.
   * A repeat arriving sooner than any playback could finish is a network retry instead.
   */
  private readonly retryWindowMs: number;
  private readonly render: RenderOptions;
  private readonly limits: Pick<
    Env,
    'CALLS_PER_NUMBER_10MIN' | 'PIN_FAILS_PER_NUMBER_HOUR' | 'PIN_FAILS_SYSTEM_MINUTE'
  >;

  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneCrypto,
    private readonly system: SystemService,
    @Inject(ENV) env: Env,
  ) {
    this.limits = env;
    this.retryWindowMs = env.IVR_RETRY_WINDOW_MS;
    this.render = {
      ...DEFAULT_RENDER_OPTIONS,
      recordFolder: env.YEMOT_NAMES_FOLDER,
      sounds: env.YEMOT_TONES === 'on' ? DEFAULT_SOUNDS : null,
    };
  }

  async next(req: YemotRequest, now: Date = new Date()): Promise<string> {
    // Safe mode: every step of every call hears a short "closed" message and is hung up.
    if (await this.system.safeMode()) return closing([he.lineClosed]);

    return this.prisma.$transaction(
      async (db) => {
        const call = await this.lockCall(db, req.callId);
        const fingerprint = requestHash(req);

        if (call.seq > 0 && call.lastRequestHash === fingerprint && call.lastResponse !== null) {
          const quick = now.getTime() - call.updatedAt.getTime() < this.retryWindowMs;
          if (call.pendingInput !== null || quick) return call.lastResponse;
        }

        const phoneHash = req.phone ? this.phones.hash(req.phone) : null;
        const isNew = call.seq === 0;

        // A new call from a blocked number, or one that calls too often, ends here.
        if (isNew && phoneHash) {
          const refusal = await this.refuse(db, phoneHash, now);
          if (refusal) {
            const response = closing(refusal);
            await db.callState.update({
              where: { apiCallId: req.callId },
              data: {
                step: 'FINISHED',
                seq: 1,
                endedAt: now,
                lastRequestHash: fingerprint,
                lastResponse: response,
              },
            });
            return response;
          }
        }

        const participantId = call.participantId ?? (await this.resolveParticipant(db, req.phone));
        const input = call.pendingInput ? req.values[call.pendingInput] : undefined;
        const snapshot = isNew ? null : toSnapshot(call);

        const { game, rejoining, full } = await this.findGame(
          db,
          snapshot,
          participantId,
          input,
          now,
        );
        const ctx: CallContext = {
          now,
          call: snapshot,
          game,
          rejoining,
          full,
          registration: this.registration(participantId),
          ...(isNew || snapshot?.step === 'ENTER_PIN'
            ? { pinGuard: await this.pinGuard(db, phoneHash, now) }
            : {}),
          input,
          me: await this.loadMe(db, game, participantId),
        };

        const decision = decideNext(ctx);
        await this.applyEffects(db, decision.effects, participantId, req.callId, phoneHash);
        // Tell the dashboards: delivered when this transaction commits.
        const touched = decision.effects.find((e) => 'sessionId' in e)?.sessionId;
        if (touched) await db.$executeRaw`SELECT pg_notify('klikerim_game', ${touched})`;

        const seq = call.seq + 1;
        const a = decision.prompt.action;
        const inputName =
          a.type === 'digits' || a.type === 'wait' || a.type === 'record'
            ? `${a.base}${seq}`
            : null;
        const response = renderPrompt(decision.prompt, inputName, this.render);

        await this.saveCall(db, req.callId, participantId, decision, {
          seq,
          inputName,
          fingerprint,
          response,
        });
        return response;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 10_000 },
    );
  }

  async end(callId: string, now: Date = new Date()): Promise<void> {
    await this.prisma.callState.updateMany({
      where: { apiCallId: callId, endedAt: null },
      data: { endedAt: now },
    });
  }

  /** Creates the row on the first request, then locks it so requests of one call run one at a time. */
  private async lockCall(db: Db, callId: string): Promise<CallState> {
    await db.$executeRaw`
      INSERT INTO call_states (api_call_id, step, updated_at)
      VALUES (${callId}, 'ENTER_PIN', now())
      ON CONFLICT (api_call_id) DO NOTHING`;
    const rows = await db.$queryRaw<{ api_call_id: string }[]>`
      SELECT api_call_id FROM call_states WHERE api_call_id = ${callId} FOR UPDATE`;
    if (rows.length !== 1) throw new Error('call state row missing after insert');
    return db.callState.findUniqueOrThrow({ where: { apiCallId: callId } });
  }

  /** Known numbers are found by their keyed hash; hidden numbers play as a one-call guest. */
  private async resolveParticipant(db: Db, phone: string | null): Promise<string> {
    if (!phone) {
      const guest = await db.participant.create({ data: { isGuest: true } });
      return guest.id;
    }
    const phoneHash = this.phones.hash(phone);
    const p = await db.participant.upsert({
      where: { phoneHash },
      update: {},
      create: { phoneHash, phoneEnc: this.phones.encrypt(phone) },
    });
    return p.id;
  }

  /** Why a new call from this number is refused, if it is: the words the caller hears. */
  private async refuse(db: Db, phoneHash: string, now: Date): Promise<string[] | null> {
    const blocked = await db.blockedNumber.findUnique({
      where: { phoneHash },
      select: { phoneHash: true },
    });
    if (blocked) return [he.goodbye];
    const recent = await db.callState.count({
      where: {
        participant: { phoneHash },
        createdAt: { gte: new Date(now.getTime() - 10 * 60_000) },
      },
    });
    return recent >= this.limits.CALLS_PER_NUMBER_10MIN ? [he.tooManyCalls, he.goodbye] : null;
  }

  /** PIN guessing limits: this number's wrong PINs in the last hour, everyone's in the last minute. */
  private async pinGuard(
    db: Db,
    phoneHash: string | null,
    now: Date,
  ): Promise<'ok' | 'strict' | 'locked'> {
    if (phoneHash) {
      const mine = await db.pinFailure.count({
        where: { phoneHash, createdAt: { gte: new Date(now.getTime() - 3_600_000) } },
      });
      if (mine >= this.limits.PIN_FAILS_PER_NUMBER_HOUR) return 'locked';
    }
    const everyone = await db.pinFailure.count({
      where: { createdAt: { gte: new Date(now.getTime() - 60_000) } },
    });
    return everyone >= this.limits.PIN_FAILS_SYSTEM_MINUTE ? 'strict' : 'ok';
  }

  /**
   * Callers are not asked to say their name: names come from the host's list (or the host types
   * them in). The decision logic still supports recording, switched off here.
   */
  private registration(participantId: string): CallContext['registration'] {
    return { needed: false, file: participantId.replace(/-/g, '') };
  }

  private async findGame(
    db: Db,
    call: CallSnapshot | null,
    participantId: string,
    input: string | undefined,
    now: Date,
  ): Promise<{ game: GameView | null; rejoining: boolean; full?: boolean }> {
    if (call && call.step === 'ENTER_PIN') {
      if (!input || !/^\d{6}$/.test(input)) return { game: null, rejoining: false };
      const s = await db.gameSession.findFirst({
        where: { pin: input, status: { not: 'ENDED' }, ...playableWhere(now) },
        select: { id: true, trialUntil: true },
      });
      return {
        game: s ? await loadGameView(db, s.id, now) : null,
        rejoining: false,
        full: s ? await trialFull(db, s, participantId) : false,
      };
    }
    if (call) {
      return {
        game: call.sessionId ? await loadGameView(db, call.sessionId, now) : null,
        rejoining: false,
      };
    }
    // New call: a caller who dropped out of a live game goes straight back into it.
    const sp = await db.sessionParticipant.findFirst({
      where: { participantId, session: { status: { not: 'ENDED' }, ...playableWhere(now) } },
      orderBy: { joinedAt: 'desc' },
      select: { sessionId: true },
    });
    if (!sp) return { game: null, rejoining: false };
    return { game: await loadGameView(db, sp.sessionId, now), rejoining: true };
  }

  private async loadMe(
    db: Db,
    game: GameView | null,
    participantId: string,
  ): Promise<CallContext['me']> {
    const me: CallContext['me'] = { answeredCurrent: false, heardCurrentAt: null, standing: null };
    if (!game) return me;

    const q = game.currentQuestion;
    if (q) {
      const [answer, heard] = await Promise.all([
        db.answer.findUnique({
          where: {
            sessionId_questionId_participantId: {
              sessionId: game.id,
              questionId: q.id,
              participantId,
            },
          },
          select: { id: true },
        }),
        db.callState.aggregate({
          where: { participantId, questionId: q.id, questionHeardAt: { not: null } },
          _min: { questionHeardAt: true },
        }),
      ]);
      me.answeredCurrent = answer !== null;
      me.heardCurrentAt = heard._min.questionHeardAt;
    }

    if (game.status === 'ENDED') {
      const rows = await db.$queryRaw<{ score: number; rank: bigint }[]>`
        SELECT score, rank FROM (
          SELECT participant_id, score,
                 RANK() OVER (ORDER BY score DESC, total_answer_ms ASC) AS rank
          FROM session_participants WHERE session_id = ${game.id}::uuid
        ) r WHERE participant_id = ${participantId}::uuid`;
      const row = rows[0];
      if (row) me.standing = { score: row.score, rank: Number(row.rank) };
    }
    return me;
  }

  private async applyEffects(
    db: Db,
    effects: Effect[],
    participantId: string,
    callId: string,
    phoneHash: string | null,
  ): Promise<void> {
    for (const e of effects) {
      switch (e.type) {
        case 'PIN_FAILED': {
          await db.pinFailure.create({ data: { phoneHash } });
          // Keep the table small: only the last day matters for the limits.
          await db.pinFailure.deleteMany({
            where: { createdAt: { lt: new Date(Date.now() - 86_400_000) } },
          });
          break;
        }
        case 'JOIN': {
          const joined = await db.sessionParticipant.createMany({
            data: [{ sessionId: e.sessionId, participantId }],
            skipDuplicates: true,
          });
          if (joined.count > 0) {
            await db.domainEvent.create({
              data: {
                sessionId: e.sessionId,
                type: 'PARTICIPANT_JOINED',
                payload: { participantId, callId },
              },
            });
          }
          break;
        }
        case 'REGISTER': {
          // The caller says their name on every game; the newest recording replaces the last one.
          // A step without a recording keeps the earlier one.
          const file = participantId.replace(/-/g, '');
          const before = await db.participant.findUniqueOrThrow({
            where: { id: participantId },
            select: { registeredAt: true },
          });
          await db.participant.update({
            where: { id: participantId },
            data: {
              registeredAt: before.registeredAt ?? new Date(),
              ...(e.recorded
                ? { nameAudioPath: recordingPath(this.render.recordFolder, file) }
                : {}),
            },
          });
          if (before.registeredAt === null || e.recorded) {
            await db.domainEvent.create({
              data: {
                type: 'PARTICIPANT_REGISTERED',
                payload: { participantId, recorded: e.recorded, callId },
              },
            });
          }
          break;
        }
        case 'SAVE_ANSWER': {
          // The unique key makes a duplicate a no-op; the score moves only when a row was inserted.
          const inserted = await db.$queryRaw<{ id: string }[]>`
            INSERT INTO answers (id, session_id, question_id, participant_id, option, answered_at, answer_ms, points)
            VALUES (gen_random_uuid(), ${e.sessionId}::uuid, ${e.questionId}::uuid, ${participantId}::uuid,
                    ${e.option}, ${e.answeredAt}, ${e.answerMs}, ${e.points})
            ON CONFLICT (session_id, question_id, participant_id) DO NOTHING
            RETURNING id`;
          if (inserted.length === 0) break;
          await db.sessionParticipant.update({
            where: { sessionId_participantId: { sessionId: e.sessionId, participantId } },
            data: { score: { increment: e.points }, totalAnswerMs: { increment: e.answerMs } },
          });
          await db.domainEvent.create({
            data: {
              sessionId: e.sessionId,
              type: 'ANSWER_SAVED',
              payload: {
                participantId,
                questionId: e.questionId,
                option: e.option,
                answerMs: e.answerMs,
                points: e.points,
              },
            },
          });
          break;
        }
      }
    }
  }

  private async saveCall(
    db: Db,
    callId: string,
    participantId: string,
    d: Decision,
    meta: { seq: number; inputName: string | null; fingerprint: string; response: string },
  ): Promise<void> {
    await db.callState.update({
      where: { apiCallId: callId },
      data: {
        participantId,
        sessionId: d.next.sessionId,
        step: d.next.step,
        questionId: d.next.questionId,
        questionHeardAt: d.next.questionHeardAt,
        pinAttempts: d.next.pinAttempts,
        seq: meta.seq,
        pendingInput: meta.inputName,
        lastRequestHash: meta.fingerprint,
        lastResponse: meta.response,
        endedAt: d.next.step === 'FINISHED' ? new Date() : null,
      },
    });
  }
}

function toSnapshot(c: CallState): CallSnapshot {
  return {
    step: c.step,
    sessionId: c.sessionId,
    questionId: c.questionId,
    questionHeardAt: c.questionHeardAt,
    pinAttempts: c.pinAttempts,
  };
}

/** Fingerprint of everything that can change between steps of one call. */
function requestHash(req: YemotRequest): string {
  const values = Object.keys(req.values)
    .sort()
    .map((k) => `${k}=${req.values[k]}`)
    .join('&');
  return createHash('sha256').update(`${req.callId}|${values}`).digest('hex');
}

/** Speaks, then hangs up: for refused calls and safe mode. */
function closing(lines: string[]): string {
  const speech = lines.map((text) => ({ kind: 'text' as const, text }));
  return renderPrompt({ speech, action: { type: 'hangup' } }, null);
}
