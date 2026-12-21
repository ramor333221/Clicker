import {
  ForbiddenException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AddCaller, ImportCallers, ImportCallersResult } from '@klikerim/contracts';
import { normalisePhone } from '@klikerim/yemot';
import { ownedBy, type Actor } from '../auth/actor';
import { formatPhone } from './format-phone';
import { trialFull, trialOver } from '../game/trial';
import { PrismaService } from '../prisma/prisma.service';
import { PhoneCrypto } from './phone-crypto';
import { RecordingNotFound, YemotFiles } from './yemot-files';

export interface CallerRow {
  id: string;
  /** The name the host typed, or null. */
  displayName: string | null;
  /** Formatted number, for the host's eyes only. */
  phone: string | null;
  hasRecording: boolean;
  /** The number is on the blocklist: its calls are refused. Hosts see it only for their players. */
  blocked: boolean;
  registeredAt: Date | null;
  games: number;
  lastPlayedAt: Date | null;
  /** Admin only: the hosts this caller belongs to (on their list, or played in their games). */
  hosts?: { id: string; name: string; callerName: string | null }[];
}

/**
 * Callers as one host sees them: everyone who joined one of the host's games (the admin sees every
 * caller). The host can name them, play their recorded name, and delete them on request.
 */
@Injectable()
export class CallersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneCrypto,
    private readonly files: YemotFiles,
  ) {}

  async list(actor: Actor): Promise<CallerRow[]> {
    const rows = await this.prisma.participant.findMany({
      where: { isGuest: false, forgottenAt: null, ...seenBy(actor) },
      include: {
        sessions: {
          where: actor.isAdmin ? {} : { session: { quiz: { hostId: actor.hostId } } },
          select: { joinedAt: true, session: { select: { quiz: { select: { hostId: true } } } } },
          orderBy: { joinedAt: 'desc' },
        },
        lists: { select: { hostId: true, displayName: true }, orderBy: { createdAt: 'desc' } },
      },
      take: 5000,
    });
    // A number typed into a list must not reveal what the system knows about it from others.
    const called = actor.isAdmin
      ? null
      : new Set(
          (
            await this.prisma.participant.findMany({
              where: { forgottenAt: null, ...calledInto(actor) },
              select: { id: true },
            })
          ).map((p) => p.id),
        );
    const known = (id: string) => called === null || called.has(id);
    const hostNames = actor.isAdmin
      ? new Map(
          (await this.prisma.host.findMany({ select: { id: true, name: true, email: true } })).map(
            (h) => [h.id, h.name ?? h.email],
          ),
        )
      : null;
    const hashes = rows.map((p) => p.phoneHash).filter((h): h is string => h !== null);
    const blocked = new Set(
      (
        await this.prisma.blockedNumber.findMany({
          where: { phoneHash: { in: hashes } },
          select: { phoneHash: true },
        })
      ).map((b) => b.phoneHash),
    );
    return rows
      .map((p) => ({
        id: p.id,
        displayName: nameFor(p, actor.hostId, actor.isAdmin),
        phone: this.phone(p.phoneEnc),
        hasRecording: p.nameAudioPath !== null && known(p.id),
        blocked: p.phoneHash !== null && blocked.has(p.phoneHash) && known(p.id),
        registeredAt: p.registeredAt,
        games: p.sessions.length,
        lastPlayedAt: p.sessions[0]?.joinedAt ?? null,
        ...(hostNames && {
          hosts: [
            ...new Set([
              ...p.lists.map((l) => l.hostId),
              ...p.sessions.map((x) => x.session.quiz.hostId),
            ]),
          ].map((id) => ({
            id,
            name: hostNames.get(id) ?? '',
            callerName: p.lists.find((l) => l.hostId === id)?.displayName ?? null,
          })),
        }),
      }))
      .sort((a, b) => (b.lastPlayedAt?.getTime() ?? 0) - (a.lastPlayedAt?.getTime() ?? 0));
  }

  /**
   * Adds or renames callers from the host's list (Excel/CSV: name + phone). A number already
   * known gets the new name; a new number is created and shows up when it calls. Numbers not on
   * any list can still join: they show as their number until the host names them.
   */
  async importList(actor: Actor, input: ImportCallers): Promise<ImportCallersResult> {
    const result: ImportCallersResult = { added: 0, updated: 0, invalid: [] };
    const seen = new Set<string>();
    for (const [i, row] of input.rows.entries()) {
      const phone = toLocalPhone(row.phone);
      if (!phone) {
        result.invalid.push({ row: i + 1, phone: row.phone });
        continue;
      }
      const phoneHash = this.phones.hash(phone);
      const { isNew } = await this.putOnList(actor, phone, row.name);
      if (isNew) result.added++;
      else if (!seen.has(phoneHash)) result.updated++;
      seen.add(phoneHash);
    }
    await this.prisma.domainEvent.create({
      data: {
        type: 'CALLERS_IMPORTED',
        payload: { hostId: actor.hostId, added: result.added, updated: result.updated },
      },
    });
    return result;
  }

  /**
   * One caller typed in by the host: added to their list (or renamed, if the number is known).
   * With a game, the caller also joins it at once: they show in the waiting room until they call,
   * and in the scores; when they call, they are already in.
   */
  async addOne(actor: Actor, input: AddCaller): Promise<{ id: string; added: boolean }> {
    const phone = toLocalPhone(input.phone);
    if (!phone) throw new BadRequestException('Invalid phone number');
    const game = input.gameId
      ? await this.prisma.gameSession.findFirst({
          where: { id: input.gameId, quiz: ownedBy(actor) },
        })
      : null;
    if (input.gameId && !game) throw new NotFoundException('Game not found');
    if (game && (game.status === 'ENDED' || trialOver(game, new Date()))) {
      throw new ConflictException('The game has ended');
    }
    if (game?.trialUntil) {
      // Checked before the number goes on the host's list, and again when the place is taken.
      const known = await this.prisma.participant.findUnique({
        where: { phoneHash: this.phones.hash(phone) },
        select: { id: true },
      });
      if (await trialFull(this.prisma, game, known?.id ?? null)) throw noRoom();
    }

    const { participant: p, isNew } = await this.putOnList(actor, phone, input.name);
    if (game) {
      const joined = await this.prisma.$transaction(async (db) => {
        if (await trialFull(db, game, p.id)) throw noRoom();
        return db.sessionParticipant.createMany({
          data: [{ sessionId: game.id, participantId: p.id }],
          skipDuplicates: true,
        });
      });
      await this.prisma.domainEvent.create({
        data: {
          sessionId: game.id,
          type: 'PARTICIPANT_ADDED',
          payload: { hostId: actor.hostId, participantId: p.id, joined: joined.count > 0 },
        },
      });
    }
    // Show the name (and the new player) at once on the game's screens.
    const live = await this.prisma.sessionParticipant.findMany({
      where: { participantId: p.id, session: { status: { not: 'ENDED' } } },
      select: { sessionId: true },
    });
    for (const l of live) {
      await this.prisma.$executeRaw`SELECT pg_notify('klikerim_game', ${l.sessionId})`;
    }
    return { id: p.id, added: isNew };
  }

  /**
   * Puts a number on the host's own list under the host's name for it. Any host may list any
   * number, also one already on another host's list: each list keeps its own name. Only the
   * admin's name is also the caller's default name, for hosts who have not named them.
   */
  private async putOnList(actor: Actor, phone: string, name: string | null) {
    const phoneHash = this.phones.hash(phone);
    const existing = await this.prisma.participant.findUnique({ where: { phoneHash } });
    const participant = existing
      ? await this.prisma.participant.update({
          where: { id: existing.id },
          data: {
            addedById: existing.addedById ?? actor.hostId,
            ...(actor.isAdmin && { displayName: name }),
          },
        })
      : await this.prisma.participant.create({
          data: {
            phoneHash,
            phoneEnc: this.phones.encrypt(phone),
            displayName: actor.isAdmin ? name : null,
            addedById: actor.hostId,
          },
        });
    const key = { hostId: actor.hostId, participantId: participant.id };
    const listed = await this.prisma.hostCaller.findUnique({
      where: { hostId_participantId: key },
    });
    await this.prisma.hostCaller.upsert({
      where: { hostId_participantId: key },
      update: { displayName: name },
      create: { ...key, displayName: name },
    });
    return { participant, isNew: !listed };
  }

  async rename(actor: Actor, id: string, displayName: string | null): Promise<CallerRow> {
    await this.mine(actor, id);
    await this.prisma.$transaction([
      // The admin's rename is the caller's name everywhere: on every user's list too, so it shows
      // in every game. A user's rename changes only their own list.
      ...(actor.isAdmin
        ? [
            this.prisma.participant.update({ where: { id }, data: { displayName } }),
            this.prisma.hostCaller.updateMany({
              where: { participantId: id },
              data: { displayName },
            }),
          ]
        : []),
      this.prisma.hostCaller.upsert({
        where: { hostId_participantId: { hostId: actor.hostId, participantId: id } },
        update: { displayName },
        create: { hostId: actor.hostId, participantId: id, displayName },
      }),
      this.prisma.domainEvent.create({
        data: { type: 'PARTICIPANT_RENAMED', payload: { hostId: actor.hostId, participantId: id } },
      }),
    ]);
    // The new name shows at once on the screens of the games this caller is in.
    const live = await this.prisma.sessionParticipant.findMany({
      where: { participantId: id, session: { status: { not: 'ENDED' } } },
      select: { sessionId: true },
    });
    for (const { sessionId } of live) {
      await this.prisma.$executeRaw`SELECT pg_notify('klikerim_game', ${sessionId})`;
    }
    const row = (await this.list(actor)).find((r) => r.id === id);
    if (!row) throw new NotFoundException('Caller not found');
    return row;
  }

  /**
   * Deletes a caller on request: number, name and recording go; their answers stay, so past
   * results and other callers' ranks do not change. A later call from the same number starts
   * over as a new caller. A caller who is only on this host's list, and whom others know too,
   * just leaves the list: anyone can open an account and list any number.
   */
  async forget(actor: Actor, id: string): Promise<void> {
    const p = await this.mine(actor, id);
    if (!(await this.played(actor, id)) && (await this.knownToOthers(actor, id))) {
      const mine = { session: { quiz: { hostId: actor.hostId } } };
      await this.prisma.$transaction([
        this.prisma.hostCaller.deleteMany({
          where: { participantId: id, hostId: actor.hostId },
        }),
        // Also out of the games this host put them in by hand; they never called those.
        this.prisma.sessionParticipant.deleteMany({
          where: {
            participantId: id,
            ...mine,
            participant: { callStates: { none: mine }, answers: { none: mine } },
          },
        }),
      ]);
      return;
    }
    await this.prisma.$transaction([
      this.prisma.participant.update({
        where: { id },
        data: {
          phoneHash: null,
          phoneEnc: null,
          displayName: null,
          nameAudioPath: null,
          forgottenAt: new Date(),
        },
      }),
      this.prisma.hostCaller.deleteMany({ where: { participantId: id } }),
      this.prisma.domainEvent.create({
        data: {
          type: 'PARTICIPANT_FORGOTTEN',
          payload: { hostId: actor.hostId, participantId: id },
        },
      }),
    ]);
    if (p.nameAudioPath) await this.files.remove(p.nameAudioPath);
  }

  /** Blocks the caller's number: new calls from it hear "goodbye" and are hung up. */
  async block(actor: Actor, id: string, note: string | undefined): Promise<void> {
    const p = await this.mine(actor, id);
    await this.mustHavePlayed(actor, id);
    if (!p.phoneHash || !p.phoneEnc) throw new NotFoundException('This caller has no number');
    await this.prisma.$transaction([
      this.prisma.blockedNumber.upsert({
        where: { phoneHash: p.phoneHash },
        update: { note: note ?? null },
        create: { phoneHash: p.phoneHash, phoneEnc: p.phoneEnc, note: note ?? null },
      }),
      this.prisma.domainEvent.create({
        data: { type: 'NUMBER_BLOCKED', payload: { hostId: actor.hostId, participantId: id } },
      }),
    ]);
  }

  async unblock(actor: Actor, id: string): Promise<void> {
    const p = await this.mine(actor, id);
    await this.mustHavePlayed(actor, id);
    if (!p.phoneHash) return;
    await this.prisma.$transaction([
      this.prisma.blockedNumber.deleteMany({ where: { phoneHash: p.phoneHash } }),
      this.prisma.domainEvent.create({
        data: { type: 'NUMBER_UNBLOCKED', payload: { hostId: actor.hostId, participantId: id } },
      }),
    ]);
  }

  /** The caller's recorded name, as WAV audio. */
  async nameAudio(actor: Actor, id: string): Promise<Buffer> {
    const p = await this.mine(actor, id);
    if (!p.nameAudioPath || !(await this.played(actor, id))) {
      throw new NotFoundException('This caller has no recorded name');
    }
    try {
      return await this.files.download(p.nameAudioPath);
    } catch (e) {
      if (e instanceof RecordingNotFound) throw new NotFoundException('Recording not found');
      throw e;
    }
  }

  /** A block holds for the whole system, so a number merely typed into a list is not enough. */
  private async mustHavePlayed(actor: Actor, id: string): Promise<void> {
    if (!(await this.played(actor, id))) {
      throw new ForbiddenException({ code: 'NOT_PLAYED', message: 'Not in any of your games' });
    }
  }

  /** Whether the caller called into a game of this host that the admin approved. */
  private async played(actor: Actor, id: string): Promise<boolean> {
    if (actor.isAdmin) return true;
    const n = await this.prisma.participant.count({ where: { id, ...calledInto(actor) } });
    return n > 0;
  }

  private async knownToOthers(actor: Actor, id: string): Promise<boolean> {
    const n = await this.prisma.participant.count({
      where: {
        id,
        OR: [
          { registeredAt: { not: null } },
          { callStates: { some: {} } },
          { lists: { some: { hostId: { not: actor.hostId } } } },
          { sessions: { some: { session: { quiz: { hostId: { not: actor.hostId } } } } } },
        ],
      },
    });
    return n > 0;
  }

  /** A caller this host may see: one who joined at least one of the host's games. */
  private async mine(actor: Actor, id: string) {
    const p = await this.prisma.participant.findFirst({
      where: { id, isGuest: false, forgottenAt: null, ...seenBy(actor) },
    });
    if (!p) throw new NotFoundException('Caller not found');
    return p;
  }

  private phone(enc: string | null): string | null {
    if (!enc) return null;
    try {
      return formatPhone(this.phones.decrypt(enc));
    } catch {
      return null;
    }
  }
}

const noRoom = () =>
  new ConflictException({ code: 'TRIAL_FULL', message: 'A trial game has two players at most' });

/** A host sees callers on their list or who joined one of their games; the admin sees all. */
function seenBy(actor: Actor) {
  return actor.isAdmin
    ? {}
    : {
        OR: [
          { lists: { some: { hostId: actor.hostId } } },
          { sessions: { some: { session: { quiz: { hostId: actor.hostId } } } } },
        ],
      };
}

/**
 * Callers who really called into an approved game of this host (a trial was approved by no one). Being put into a game by hand
 * does not count: any host can do that with any number.
 */
function calledInto(actor: Actor) {
  const session = {
    approval: 'APPROVED' as const,
    trialUntil: null,
    quiz: { hostId: actor.hostId },
  };
  return { OR: [{ callStates: { some: { session } } }, { answers: { some: { session } } }] };
}

/**
 * The host's own name for the caller, else the admin's name for them. The admin sees every list,
 * so without a name of their own they get the newest one a host gave.
 */
export function nameFor(
  p: { displayName: string | null; lists?: { hostId: string; displayName: string | null }[] },
  hostId: string,
  isAdmin: boolean,
): string | null {
  return (
    p.lists?.find((l) => l.hostId === hostId)?.displayName ??
    p.displayName ??
    (isAdmin ? (p.lists?.find((l) => l.displayName)?.displayName ?? null) : null)
  );
}

/**
 * A number from a list, as Yemot reports callers: 0XXXXXXXXX. Excel often drops the leading 0
 * ("501234567"), and lists may use +972.
 */
export function toLocalPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  if (/^[1-9]\d{7,8}$/.test(digits)) return normalisePhone(`0${digits}`);
  return normalisePhone(digits);
}
