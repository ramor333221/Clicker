import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';

export const TOKEN = 'integration-test-token-0123456789';
/** Short retry window so tests can simulate a playback by waiting just longer than it. */
export const RETRY_WINDOW_MS = 200;
export const playback = () => new Promise((r) => setTimeout(r, RETRY_WINDOW_MS + 50));
const apiDir = resolve(__dirname, '..');
const prismaCli = resolve(apiDir, 'node_modules/prisma/build/index.js');

export interface Stack {
  pg: StartedPostgreSqlContainer;
  app: NestExpressApplication;
  baseUrl: string;
  prisma: PrismaClient;
  stop(): Promise<void>;
}

export function prisma(args: string[], env: NodeJS.ProcessEnv = process.env): string {
  return execFileSync(process.execPath, [prismaCli, ...args], {
    cwd: apiDir,
    env,
    stdio: 'pipe',
  }).toString();
}

/** A throwaway PostgreSQL 16 with all migrations applied, and the real app on a real port. */
export async function startStack(env: Record<string, string> = {}): Promise<Stack> {
  const pg = await new PostgreSqlContainer('postgres:16-alpine').start();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: pg.getConnectionUri(),
    YEMOT_TOKEN: TOKEN,
    JWT_SECRET: 'x'.repeat(32),
    PHONE_HASH_KEY: randomBytes(32).toString('base64'),
    PHONE_ENC_KEY: randomBytes(32).toString('base64'),
    LOG_LEVEL: process.env.TEST_LOG_LEVEL ?? 'fatal',
    IVR_RETRY_WINDOW_MS: String(RETRY_WINDOW_MS),
    // Simulated callers poll far faster than Yemot; the flood limit has its own tests.
    IVR_REQUESTS_PER_CALL_10S: '100000',
    ...env,
  });
  prisma(['migrate', 'deploy']);

  const { AppModule } = await import('../src/app.module');
  const { PrismaService } = await import('../src/prisma/prisma.service');
  const { configureApp } = await import('../src/configure-app');
  const { ENV } = await import('../src/config/config.module');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule.for(process.env.RUNTIME === 'serverless' ? 'serverless' : 'server')],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: process.env.TEST_LOG_LEVEL ? ['error'] : false,
  });
  configureApp(app, app.get(ENV));
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;

  return {
    pg,
    app,
    baseUrl: `http://127.0.0.1:${port}`,
    prisma: app.get(PrismaService),
    async stop() {
      await app.close();
      await pg.stop();
    },
  };
}
