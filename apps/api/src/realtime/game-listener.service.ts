import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Client } from 'pg';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

export const GAME_CHANNEL = 'klikerim_game';

/**
 * Holds one PostgreSQL connection that LISTENs for game changes. Every saved answer, join and
 * host action runs NOTIFY in its own transaction, so a change is announced only once committed.
 * Reconnects with backoff; while disconnected, dashboards still refresh from the REST endpoint.
 */
@Injectable()
export class GameListenerService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(GameListenerService.name);
  private client: Client | null = null;
  private stopped = false;
  private retryMs = 500;
  private readonly handlers = new Set<(sessionId: string) => void>();

  constructor(@Inject(ENV) private readonly env: Env) {}

  onChange(handler: (sessionId: string) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  onModuleInit(): void {
    void this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    await this.client?.end().catch(() => undefined);
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const client = new Client({ connectionString: this.env.DATABASE_URL });
    client.on('notification', (msg) => {
      if (msg.channel !== GAME_CHANNEL || !msg.payload) return;
      for (const h of this.handlers) h(msg.payload);
    });
    client.on('error', (err) => {
      this.log.warn(`LISTEN connection lost: ${String(err)}`);
      this.reconnect(client);
    });
    client.on('end', () => this.reconnect(client));
    try {
      await client.connect();
      await client.query(`LISTEN ${GAME_CHANNEL}`);
      this.client = client;
      this.retryMs = 500;
    } catch (err) {
      this.log.warn(`LISTEN connection failed, retrying: ${String(err)}`);
      this.reconnect(client);
    }
  }

  private reconnect(old: Client): void {
    if (this.stopped || (this.client && this.client !== old)) return;
    this.client = null;
    old.removeAllListeners();
    void old.end().catch(() => undefined);
    const wait = this.retryMs;
    this.retryMs = Math.min(this.retryMs * 2, 10_000);
    setTimeout(() => void this.connect(), wait).unref();
  }
}
