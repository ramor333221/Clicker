import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Runs the real migrations against a throwaway PostgreSQL 16 and boots the real app.
describe('readiness against a real database', () => {
  let pg: StartedPostgreSqlContainer;
  let app: INestApplication;

  beforeAll(async () => {
    pg = await new PostgreSqlContainer('postgres:16-alpine').start();
    Object.assign(process.env, {
      NODE_ENV: 'test',
      DATABASE_URL: pg.getConnectionUri(),
      YEMOT_TOKEN: 'test-token-0123456789',
      JWT_SECRET: 'x'.repeat(32),
      PHONE_HASH_KEY: randomBytes(32).toString('base64'),
      PHONE_ENC_KEY: randomBytes(32).toString('base64'),
      LOG_LEVEL: 'fatal',
    });
    const apiDir = resolve(__dirname, '..');
    execFileSync(
      process.execPath,
      [resolve(apiDir, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy'],
      { cwd: apiDir, env: process.env, stdio: 'pipe' },
    );
    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('GET /ready is 200 once migrations ran', async () => {
    await request(app.getHttpServer()).get('/ready').expect(200, { status: 'ready' });
  });

  it('allows one active game per PIN, and reuse after the game ends', async () => {
    const { PrismaService } = await import('../src/prisma/prisma.service');
    const prisma = app.get(PrismaService);
    const host = await prisma.host.create({ data: { email: 'h@example.com', passwordHash: 'x' } });
    const quiz = await prisma.quiz.create({ data: { hostId: host.id, title: 't', mode: 'QUIZ' } });

    const first = await prisma.gameSession.create({ data: { quizId: quiz.id, pin: '123456' } });
    await expect(
      prisma.gameSession.create({ data: { quizId: quiz.id, pin: '123456' } }),
    ).rejects.toThrow();

    await prisma.gameSession.update({ where: { id: first.id }, data: { status: 'ENDED' } });
    await expect(
      prisma.gameSession.create({ data: { quizId: quiz.id, pin: '123456' } }),
    ).resolves.toBeTruthy();
  });
});
