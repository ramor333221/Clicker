import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma, startStack, type Stack } from './stack';

describe('database and readiness', () => {
  let s: Stack;
  beforeAll(async () => {
    s = await startStack();
  });
  afterAll(() => s?.stop());

  it('GET /ready is 200 once migrations ran', async () => {
    await request(s.app.getHttpServer()).get('/ready').expect(200, { status: 'ready' });
  });

  it('the migrations produce exactly the Prisma schema (no drift)', () => {
    // Exit code 0 = no difference between the migrated database and schema.prisma.
    expect(() =>
      prisma([
        'migrate',
        'diff',
        '--from-url',
        process.env.DATABASE_URL!,
        '--to-schema-datamodel',
        'prisma/schema.prisma',
        '--exit-code',
      ]),
    ).not.toThrow();
  });

  it('allows one active game per PIN, and reuse after the game ends', async () => {
    const host = await s.prisma.host.create({
      data: { email: 'h@example.com', passwordHash: 'x' },
    });
    const quiz = await s.prisma.quiz.create({
      data: { hostId: host.id, title: 't', mode: 'QUIZ' },
    });
    const first = await s.prisma.gameSession.create({ data: { quizId: quiz.id, pin: '123456' } });
    await expect(
      s.prisma.gameSession.create({ data: { quizId: quiz.id, pin: '123456' } }),
    ).rejects.toThrow();
    await s.prisma.gameSession.update({ where: { id: first.id }, data: { status: 'ENDED' } });
    await expect(
      s.prisma.gameSession.create({ data: { quizId: quiz.id, pin: '123456' } }),
    ).resolves.toBeTruthy();
  });

  it('refuses to change an audit-log row', async () => {
    const e = await s.prisma.domainEvent.create({ data: { type: 'TEST', payload: {} } });
    await expect(
      s.prisma.domainEvent.update({ where: { id: e.id }, data: { type: 'X' } }),
    ).rejects.toThrow();
  });
});
