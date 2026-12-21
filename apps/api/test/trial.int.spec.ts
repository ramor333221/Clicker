import { FakePhone, HostClient, type HostError } from '@klikerim/call-sim';
import type { CreateQuizInput } from '@klikerim/contracts';
import { prompts as he } from '@klikerim/domain';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { startStack, TOKEN, type Stack } from './stack';

const SECRET = 'cron-secret-for-tests-0123456789';
const HOUR = 3_600_000;
let s: Stack;
let admin: HostClient;
let bob: HostClient;
let quizId: string;

const quiz: CreateQuizInput = {
  title: 'חידון',
  mode: 'QUIZ',
  questions: [
    { text: 'שאלה אחת', options: ['א', 'ב'], correctOption: 2, timeLimitSec: 20 },
    { text: 'שאלה שתיים', options: ['ד', 'ה'], correctOption: 1, timeLimitSec: 20 },
  ],
};

async function makeHost(email: string, role: 'ADMIN' | 'HOST') {
  await s.prisma.host.create({
    data: { email, role, passwordHash: await hashPassword('host-password-1') },
  });
  const c = new HostClient(s.baseUrl);
  await c.login(email, 'host-password-1');
  return c;
}

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    return (e as HostError).status;
  }
}

/** Calls and enters the code; returns the phone and the server's reply. */
async function join(pin: string, phone: string) {
  const p = new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone });
  await p.dialIn();
  await p.press(pin);
  return p;
}
const heard = (p: FakePhone) => JSON.stringify(p.last);

const age = (id: string, ms: number) =>
  s.prisma.gameSession.update({
    where: { id },
    data: { trialUntil: new Date(Date.now() - ms) },
  });

type Row = { id: string; status: string; trialUntil: string | null };
const games = () => bob.request<Row[]>('GET', '/api/games');
const quizNow = () =>
  bob.request<{ locked: boolean; canTry: boolean }>('GET', `/api/quizzes/${quizId}`);

beforeAll(async () => {
  s = await startStack({ CRON_SECRET: SECRET });
  admin = await makeHost('admin@example.com', 'ADMIN');
  bob = await makeHost('bob@example.com', 'HOST');
}, 180_000);
afterAll(() => s?.stop());
beforeEach(async () => {
  await s.prisma.gameSession.deleteMany();
  quizId = (await bob.createQuiz(quiz)).id;
});

describe('trial games', () => {
  it('open at once for five minutes, without approval and without locking the quiz', async () => {
    const real = await bob.startGame(quizId);
    expect(real.pin).toBeNull();
    const g = await bob.startGame(quizId, true);
    expect(g.pin).toMatch(/^\d{6}$/);

    const snap = (await bob.state(g.id)) as unknown as Row & { serverNow: string };
    const left = Date.parse(snap.trialUntil!) - Date.parse(snap.serverNow);
    expect(left).toBeGreaterThan(4.8 * 60_000);
    expect(left).toBeLessThanOrEqual(5 * 60_000);

    // The admin sees only the real request, and cannot approve a trial.
    const waiting = await admin.request<Row[]>('GET', '/api/admin/games');
    expect(waiting.map((x) => x.id)).toEqual([real.id]);
    expect(await status(admin.request('POST', `/api/admin/games/${g.id}/approve`))).toBe(409);

    await bob.request('DELETE', `/api/quizzes/${(await bob.createQuiz(quiz)).id}`);
    await s.prisma.gameSession.delete({ where: { id: real.id } });
    expect(await quizNow()).toMatchObject({ locked: false, canTry: true });
  });

  it('takes two players; the third is told so, and the first two may call again', async () => {
    const g = await bob.startGame(quizId, true);
    await join(g.pin, '0501111111');
    const second = await join(g.pin, '0502222222');
    expect(heard(second)).toContain(he.joined);
    const third = await join(g.pin, '0503333333');
    expect(heard(third)).toContain(he.trialFull);
    expect(await s.prisma.sessionParticipant.count({ where: { sessionId: g.id } })).toBe(2);

    const add = (phone: string) =>
      bob.request('POST', '/api/callers', { phone, name: 'דוד', gameId: g.id });
    expect(await status(add('0503333333'))).toBe(409);
    expect(await status(add('0501111111'))).toBe(200);

    const again = new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone: '0501111111' });
    await again.dialIn();
    expect(heard(again)).toContain(he.welcomeBack);
  });

  it('two callers at the same moment cannot both take the last place', async () => {
    const g = await bob.startGame(quizId, true);
    await Promise.all(
      ['0504000001', '0504000002', '0504000003', '0504000004'].map((n) => join(g.pin, n)),
    );
    expect(await s.prisma.sessionParticipant.count({ where: { sessionId: g.id } })).toBe(2);
  });

  it('ends by itself when the five minutes are over', async () => {
    const g = await bob.startGame(quizId, true);
    const p = await join(g.pin, '0505555555');
    const opened = await bob.act(g.id, { action: 'OPEN_NEXT', version: g.version });
    await age(g.id, 1_000);

    await p.press('2');
    expect(heard(p)).toContain(he.gameOver);
    expect(heard(await join(g.pin, '0506666666'))).toContain(he.pinNotFound);
    expect(await status(bob.act(g.id, { action: 'CLOSE', version: opened.version }))).toBe(409);
    expect((await bob.state(g.id)).status).toBe('ENDED');
    expect(await s.prisma.answer.count({ where: { sessionId: g.id } })).toBe(0);
  });

  it('a new trial takes the place of the one before', async () => {
    const a = await bob.startGame(quizId, true);
    const b = await bob.startGame(quizId, true);
    expect((await bob.state(a.id)).status).toBe('ENDED');
    expect((await bob.state(b.id)).status).toBe('LOBBY');
  });

  it('starts with the question order and screen language of the waiting game', async () => {
    type Order = { questions: { id: string }[] };
    const order = async (id: string) =>
      (await bob.request<Order>('GET', `/api/games/${id}/order`)).questions.map((q) => q.id);
    const real = await bob.startGame(quizId);
    const turned = (await order(real.id)).reverse();
    await bob.request('PUT', `/api/games/${real.id}/order`, { order: turned });
    await bob.request('PUT', `/api/games/${real.id}/language`, { lang: 'en' });

    const g = await bob.startGame(quizId, true);
    expect(await order(g.id)).toEqual(turned);
    expect(await bob.state(g.id)).toMatchObject({ screenLang: 'en' });

    // Without a waiting game, the next trial goes on from the last one.
    await s.prisma.gameSession.delete({ where: { id: real.id } });
    const again = await bob.startGame(quizId, true);
    expect(await order(again.id)).toEqual(turned);
  });

  it('has every action of a real game', async () => {
    const g = await bob.startGame(quizId, true);
    await join(g.pin, '0508888888');
    let { version } = g;
    const act = async (action: 'OPEN_NEXT' | 'PAUSE' | 'RESUME' | 'CLOSE' | 'VOID' | 'END') => {
      const r = await bob.act(g.id, { action, version });
      version = r.version;
      return r.status;
    };
    expect(await act('OPEN_NEXT')).toBe('QUESTION_OPEN');
    expect(await act('PAUSE')).toBe('PAUSED');
    expect(await act('RESUME')).toBe('QUESTION_OPEN');
    expect(await act('CLOSE')).toBe('QUESTION_CLOSED');
    const q = (await bob.state(g.id)).question!;
    const put = (path: string, body: object) =>
      status(bob.request('PUT', `/api/games/${g.id}/${path}`, body));
    expect(await put(`questions/${q.id}/correct`, { option: 1 })).toBe(200);
    expect(await put('board', { board: 'TOP10' })).toBe(200);
    expect(await put('language', { lang: 'en' })).toBe(200);
    await act('VOID');
    const open = await bob.act(g.id, { action: 'OPEN_AT', version, position: 2 });
    expect(open.status).toBe('QUESTION_OPEN');
    version = open.version;
    expect(await act('END')).toBe('ENDED');
    expect(await status(bob.request('GET', `/api/games/${g.id}/results`))).toBe(200);
    expect(await status(bob.request('GET', `/api/games/${g.id}/integrity`))).toBe(200);
  });

  it('is offered until the admin approves the quiz', async () => {
    const real = await bob.startGame(quizId);
    expect((await quizNow()).canTry).toBe(true);
    await admin.request('POST', `/api/admin/games/${real.id}/approve`);
    expect((await quizNow()).canTry).toBe(false);
    expect(await status(bob.startGame(quizId, true))).toBe(409);
  });

  it('stays in the history for 24 hours, then is gone and deleted', async () => {
    const g = await bob.startGame(quizId, true);
    await join(g.pin, '0507777777');
    await age(g.id, 23 * HOUR);
    expect((await games()).map((x) => x.id)).toEqual([g.id]);
    expect(await status(bob.request('GET', `/api/games/${g.id}/results`))).toBe(200);

    await age(g.id, 24 * HOUR + 1_000);
    expect(await games()).toEqual([]);
    expect(await status(bob.state(g.id))).toBe(404);
    const r = await fetch(`${s.baseUrl}/internal/cleanup`, {
      headers: { authorization: `Bearer ${SECRET}` },
    });
    expect(await r.json()).toEqual({ deletedGames: 1 });
    expect(await s.prisma.gameSession.count()).toBe(0);
    expect(await s.prisma.callState.count({ where: { sessionId: g.id } })).toBe(0);
  });

  it('keeps its results when only the name changes, and drops them with changed questions', async () => {
    const g = await bob.startGame(quizId, true);
    await bob.request('PUT', `/api/quizzes/${quizId}`, { ...quiz, title: 'שם אחר' });
    expect(await status(bob.state(g.id))).toBe(200);
    await bob.request('PUT', `/api/quizzes/${quizId}`, {
      ...quiz,
      questions: quiz.questions.slice(0, 1),
    });
    expect(await status(bob.state(g.id))).toBe(404);
  });
});
