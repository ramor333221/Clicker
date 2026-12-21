import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startStack, type Stack } from './stack';

const SECRET = 'cron-secret-for-tests-0123456789';
const DAY = 86_400_000;
let s: Stack;

beforeAll(async () => {
  s = await startStack({ CRON_SECRET: SECRET });
}, 180_000);
afterAll(async () => {
  await s?.stop();
});

const cleanup = (auth?: string) =>
  fetch(`${s.baseUrl}/internal/cleanup`, { headers: auth ? { authorization: auth } : {} });

describe('30-day clean-up of ended games', () => {
  it('refuses anyone without the secret', async () => {
    expect((await cleanup()).status).toBe(403);
    expect((await cleanup('Bearer wrong')).status).toBe(403);
  });

  it('deletes only games that ended over 30 days ago, with all their data', async () => {
    const host = await s.prisma.host.create({
      data: { email: 'r@example.com', passwordHash: 'x' },
    });
    const quiz = await s.prisma.quiz.create({
      data: {
        hostId: host.id,
        title: 'Q',
        mode: 'QUIZ',
        questions: {
          create: {
            position: 1,
            text: 'A?',
            options: ['1', '2'],
            correctOption: 1,
            timeLimitSec: 20,
          },
        },
      },
      include: { questions: true },
    });
    const caller = await s.prisma.participant.create({ data: { displayName: 'Caller' } });
    const game = async (pin: string, status: 'ENDED' | 'LOBBY', daysAgo: number) => {
      const g = await s.prisma.gameSession.create({
        data: {
          quizId: quiz.id,
          pin,
          status,
          createdAt: new Date(Date.now() - 60 * DAY),
          endedAt: status === 'ENDED' ? new Date(Date.now() - daysAgo * DAY) : null,
          participants: { create: { participantId: caller.id } },
          events: { create: { type: 'TEST', payload: {} } },
          callStates: { create: { apiCallId: pin, step: 'FINISHED', participantId: caller.id } },
          answers: {
            create: {
              participantId: caller.id,
              questionId: quiz.questions[0]!.id,
              option: 1,
              answeredAt: new Date(),
              answerMs: 5,
              points: 1,
            },
          },
        },
      });
      return g.id;
    };
    const old = await game('111111', 'ENDED', 31);
    const recent = await game('222222', 'ENDED', 29);
    const open = await game('333333', 'LOBBY', 0);

    await s.prisma.systemSettings.upsert({
      where: { id: 1 },
      update: { safeMode: true },
      create: { id: 1, safeMode: true },
    });
    await new Promise((r) => setTimeout(r, 2_100));
    expect(await (await cleanup(`Bearer ${SECRET}`)).json()).toEqual({ deletedGames: 0 });
    await s.prisma.systemSettings.update({ where: { id: 1 }, data: { safeMode: false } });
    await new Promise((r) => setTimeout(r, 2_100));

    expect(await (await cleanup(`Bearer ${SECRET}`)).json()).toEqual({ deletedGames: 1 });
    const left = await s.prisma.gameSession.findMany({ select: { id: true } });
    expect(left.map((g) => g.id).sort()).toEqual([recent, open].sort());
    expect(await s.prisma.answer.count()).toBe(2);
    expect(await s.prisma.sessionParticipant.count()).toBe(2);
    expect(await s.prisma.callState.count()).toBe(2);
    expect(await s.prisma.domainEvent.count({ where: { sessionId: old } })).toBe(0);
    expect(await s.prisma.domainEvent.count({ where: { type: 'TEST' } })).toBe(2);
    expect(await s.prisma.quiz.count()).toBe(1);
    expect(await s.prisma.participant.count()).toBe(1);
    expect(await (await cleanup(`Bearer ${SECRET}`)).json()).toEqual({ deletedGames: 0 });
  });
});
