import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateUser } from '@klikerim/contracts';
import { Prisma, type HostStatus } from '@prisma/client';
import { GAME_APPROVAL_MS, type Actor } from '../auth/actor';
import { hashPassword } from '../auth/password';
import { PrismaService } from '../prisma/prisma.service';

type Db = Prisma.TransactionClient;

/**
 * What only the admin does: approve, block and delete accounts, and approve each game a host
 * opens (an approval lasts 30 days and can be renewed). Every change is written to the audit log.
 */
@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  /** What waits for the admin, for the badge on the dashboard. */
  async summary() {
    const [pendingUsers, pendingGames] = await Promise.all([
      this.prisma.host.count({ where: { status: 'PENDING' } }),
      this.prisma.gameSession.count({ where: { approval: 'PENDING', status: { not: 'ENDED' } } }),
    ]);
    return { pendingUsers, pendingGames, total: pendingUsers + pendingGames };
  }

  async users() {
    const hosts = await this.prisma.host.findMany({
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      include: { _count: { select: { quizzes: true } } },
    });
    const live = await this.prisma.gameSession.groupBy({
      by: ['quizId'],
      where: { status: { not: 'ENDED' }, trialUntil: null },
      _count: { _all: true },
    });
    const quizHosts = new Map(
      (
        await this.prisma.quiz.findMany({
          where: { id: { in: live.map((l) => l.quizId) } },
          select: { id: true, hostId: true },
        })
      ).map((q) => [q.id, q.hostId]),
    );
    const liveByHost = new Map<string, number>();
    for (const l of live) {
      const h = quizHosts.get(l.quizId);
      if (h) liveByHost.set(h, (liveByHost.get(h) ?? 0) + l._count._all);
    }
    return hosts.map((h) => ({
      id: h.id,
      email: h.email,
      name: h.name,
      phone: h.phone,
      isAdmin: h.role === 'ADMIN',
      status: h.status,
      createdAt: h.createdAt,
      quizzes: h._count.quizzes,
      liveGames: liveByHost.get(h.id) ?? 0,
    }));
  }

  /** The admin adds an account directly; it is active at once. */
  async createUser(actor: Actor, input: CreateUser): Promise<{ id: string }> {
    try {
      const host = await this.prisma.host.create({
        data: {
          email: input.email,
          name: input.name,
          passwordHash: await hashPassword(input.password),
          status: 'ACTIVE',
        },
        select: { id: true },
      });
      await this.event(this.prisma, 'HOST_CREATED_BY_ADMIN', actor, { targetHostId: host.id });
      return host;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({ code: 'EMAIL_TAKEN', message: 'Email already registered' });
      }
      throw e;
    }
  }

  async approveUser(actor: Actor, id: string): Promise<void> {
    await this.setStatus(actor, id, 'ACTIVE', 'HOST_APPROVED');
  }

  async unblockUser(actor: Actor, id: string): Promise<void> {
    await this.setStatus(actor, id, 'ACTIVE', 'HOST_UNBLOCKED');
  }

  /** Blocks at once: the next request of that host is refused and their running games end. */
  async blockUser(actor: Actor, id: string): Promise<void> {
    await this.setStatus(actor, id, 'BLOCKED', 'HOST_BLOCKED');
  }

  async resetPassword(actor: Actor, id: string, password: string): Promise<void> {
    await this.target(actor, id, { allowSelf: true });
    await this.prisma.$transaction(async (db) => {
      await db.host.update({ where: { id }, data: { passwordHash: await hashPassword(password) } });
      await this.event(db, 'HOST_PASSWORD_RESET', actor, { targetHostId: id });
    });
  }

  /** Changes the name shown instead of the email (the admin may rename themselves too). */
  async renameUser(actor: Actor, id: string, name: string): Promise<void> {
    await this.target(actor, id, { allowSelf: true });
    await this.prisma.$transaction(async (db) => {
      await db.host.update({ where: { id }, data: { name } });
      await this.event(db, 'HOST_RENAMED', actor, { targetHostId: id });
    });
  }

  /** Deletes the account with its quizzes and games. Callers and the audit log stay. */
  async deleteUser(actor: Actor, id: string): Promise<void> {
    await this.target(actor, id);
    await this.prisma.$transaction(async (db) => {
      await this.endLiveGames(db, actor, id);
      await db.host.delete({ where: { id } });
      await this.event(db, 'HOST_DELETED', actor, { targetHostId: id });
    });
  }

  /** Games that wait for approval, and approved games whose 30 days are running. */
  async games(now: Date = new Date()) {
    const games = await this.prisma.gameSession.findMany({
      where: {
        status: { not: 'ENDED' },
        OR: [{ approval: 'PENDING' }, { approval: 'APPROVED', approvedUntil: { not: null } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
      include: {
        quiz: {
          select: {
            title: true,
            mode: true,
            host: { select: { email: true, name: true } },
            _count: { select: { questions: true } },
          },
        },
      },
    });
    return games.map((g) => ({
      id: g.id,
      title: g.quiz.title,
      mode: g.quiz.mode,
      questionCount: g.quiz._count.questions,
      owner: g.quiz.host.name ?? g.quiz.host.email,
      ownerEmail: g.quiz.host.email,
      status: g.status,
      approval: g.approval,
      approvedUntil: g.approvedUntil,
      expired: g.approvedUntil !== null && g.approvedUntil <= now,
      createdAt: g.createdAt,
    }));
  }

  /** Approves a game for 30 days from now; on an approved game it renews the 30 days. */
  async approveGame(actor: Actor, id: string, now: Date = new Date()) {
    const until = new Date(now.getTime() + GAME_APPROVAL_MS);
    await this.prisma.$transaction(async (db) => {
      const g = await this.openGame(db, id);
      await db.gameSession.update({
        where: { id },
        data: { approval: 'APPROVED', approvedUntil: until, version: { increment: 1 } },
      });
      await db.domainEvent.create({
        data: {
          sessionId: id,
          type: g.approval === 'APPROVED' ? 'GAME_APPROVAL_RENEWED' : 'GAME_APPROVED',
          payload: { hostId: actor.hostId, approvedUntil: until.toISOString() },
        },
      });
      await db.$executeRaw`SELECT pg_notify('klikerim_game', ${id})`;
    });
    return { approvedUntil: until };
  }

  /** Refuses a game: it ends at once and its PIN is free again. */
  async rejectGame(actor: Actor, id: string, now: Date = new Date()): Promise<void> {
    await this.prisma.$transaction(async (db) => {
      await this.openGame(db, id);
      await db.gameSession.update({
        where: { id },
        data: { approval: 'REJECTED', status: 'ENDED', endedAt: now, version: { increment: 1 } },
      });
      await db.domainEvent.create({
        data: { sessionId: id, type: 'GAME_REJECTED', payload: { hostId: actor.hostId } },
      });
      await db.$executeRaw`SELECT pg_notify('klikerim_game', ${id})`;
    });
  }

  /**
   * Deletes a game with its answers, players and audit log; a running game is cut off at once
   * (callers in it are asked for a PIN again). Its quiz stays. Kept in the log: who deleted what.
   */
  async deleteGame(actor: Actor, id: string): Promise<void> {
    await this.prisma.$transaction(async (db) => {
      const g = await db.gameSession.findUnique({
        where: { id },
        include: { quiz: { select: { title: true, hostId: true } } },
      });
      if (!g) throw new NotFoundException('Game not found');
      await db.gameSession.delete({ where: { id } });
      await db.domainEvent.create({
        data: {
          type: 'GAME_DELETED',
          payload: {
            hostId: actor.hostId,
            gameId: id,
            ownerHostId: g.quiz.hostId,
            title: g.quiz.title,
            status: g.status,
          },
        },
      });
      await db.$executeRaw`SELECT pg_notify('klikerim_game', ${id})`;
    });
  }

  /** The admin's own contact phone, shown to hosts as whom to ask for approval. */
  async setContactPhone(actor: Actor, phone: string | null): Promise<void> {
    await this.prisma.host.update({ where: { id: actor.hostId }, data: { phone } });
  }

  private async setStatus(actor: Actor, id: string, status: HostStatus, type: string) {
    await this.target(actor, id);
    await this.prisma.$transaction(async (db) => {
      await db.host.update({ where: { id }, data: { status } });
      if (status === 'BLOCKED') await this.endLiveGames(db, actor, id);
      await this.event(db, type, actor, { targetHostId: id });
    });
  }

  /** Ends every running game of a host (when the host is blocked or deleted). */
  private async endLiveGames(db: Db, actor: Actor, hostId: string, now: Date = new Date()) {
    const live = await db.gameSession.findMany({
      where: { status: { not: 'ENDED' }, quiz: { hostId } },
      select: { id: true },
    });
    for (const g of live) {
      await db.gameSession.update({
        where: { id: g.id },
        data: { status: 'ENDED', endedAt: now, version: { increment: 1 } },
      });
      await db.domainEvent.create({
        data: {
          sessionId: g.id,
          type: 'GAME_ENDED',
          payload: { hostId: actor.hostId, by: 'admin' },
        },
      });
      await db.$executeRaw`SELECT pg_notify('klikerim_game', ${g.id})`;
    }
  }

  /** An account the admin may change: never another admin, and not themself unless allowed. */
  private async target(actor: Actor, id: string, opts: { allowSelf?: boolean } = {}) {
    const host = await this.prisma.host.findUnique({ where: { id } });
    if (!host) throw new NotFoundException('User not found');
    if (host.id === actor.hostId ? !opts.allowSelf : host.role === 'ADMIN') {
      throw new BadRequestException({ code: 'ADMIN_ACCOUNT', message: 'Not on an admin account' });
    }
    return host;
  }

  private async openGame(db: Db, id: string) {
    const g = await db.gameSession.findUnique({ where: { id } });
    if (!g) throw new NotFoundException('Game not found');
    if (g.trialUntil) throw new ConflictException('A trial game needs no approval');
    if (g.status === 'ENDED') throw new ConflictException('This game has already ended');
    return g;
  }

  private async event(db: Db | PrismaService, type: string, actor: Actor, payload: object) {
    await db.domainEvent.create({
      data: { type, payload: { hostId: actor.hostId, ...payload } as Prisma.InputJsonValue },
    });
  }
}
