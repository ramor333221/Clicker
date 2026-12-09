import { Logger, OnModuleDestroy } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { SESSION_COOKIE, SessionService } from '../auth/session.service';
import { GameService } from '../game/game.service';
import { PrismaService } from '../prisma/prisma.service';
import { readCookie } from './cookies';
import { GameListenerService } from './game-listener.service';

/** Changes are collected and sent at most this often, so 200 answers in 2 s stay light. */
export const FLUSH_MS = 250;
const WatchSchema = z.object({ gameId: z.string().uuid() }).strict();
const room = (gameId: string) => `game:${gameId}`;

/**
 * Pushes live game snapshots to the host's dashboard and projector. Socket.IO path: /ws/socket.io.
 * A socket must carry a valid session cookie, and may watch only its own host's games.
 */
@WebSocketGateway({ path: '/ws/socket.io' })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy {
  private readonly log = new Logger(RealtimeGateway.name);
  @WebSocketServer() server!: Server;
  private readonly dirty = new Set<string>();
  private timer: NodeJS.Timeout | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly sessions: SessionService,
    private readonly games: GameService,
    private readonly prisma: PrismaService,
    private readonly listener: GameListenerService,
  ) {}

  afterInit(): void {
    this.unsubscribe = this.listener.onChange((id) => this.dirty.add(id));
    this.timer = setInterval(() => void this.flush(), FLUSH_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.unsubscribe?.();
  }

  async handleConnection(client: Socket): Promise<void> {
    const token = readCookie(client.handshake.headers.cookie, SESSION_COOKIE);
    const session = await this.sessions.verify(token);
    if (!session) {
      client.emit('unauthorized');
      client.disconnect(true);
      return;
    }
    client.data.hostId = session.hostId;
  }

  /** Joins the game's room and sends its current state at once. Ack: { ok } or { error }. */
  @SubscribeMessage('watch')
  async watch(@ConnectedSocket() client: Socket, @MessageBody() body: unknown) {
    const parsed = WatchSchema.safeParse(body);
    const hostId = client.data.hostId as string | undefined;
    if (!parsed.success || !hostId) return { error: 'bad_request' };
    const { gameId } = parsed.data;
    const owned = await this.prisma.gameSession.count({ where: { id: gameId, quiz: { hostId } } });
    if (owned === 0) return { error: 'not_found' };

    await client.join(room(gameId));
    client.emit('game', await this.games.snapshotById(gameId));
    return { ok: true };
  }

  @SubscribeMessage('unwatch')
  async unwatch(@ConnectedSocket() client: Socket, @MessageBody() body: unknown) {
    const parsed = WatchSchema.safeParse(body);
    if (parsed.success) await client.leave(room(parsed.data.gameId));
    return { ok: true };
  }

  private async flush(): Promise<void> {
    if (this.dirty.size === 0) return;
    const ids = [...this.dirty];
    this.dirty.clear();
    for (const id of ids) {
      if ((this.server.sockets.adapter.rooms.get(room(id))?.size ?? 0) === 0) continue;
      try {
        this.server.to(room(id)).emit('game', await this.games.snapshotById(id));
      } catch (err) {
        this.log.warn(`could not push game snapshot ${id}: ${String(err)}`);
      }
    }
  }
}
