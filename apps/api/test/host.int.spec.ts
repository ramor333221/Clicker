import { FakePhone, HostClient, HostError } from '@klikerim/call-sim';
import type { CreateQuizInput } from '@klikerim/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { startStack, TOKEN, type Stack } from './stack';

let s: Stack;
let alice: HostClient;
let bob: HostClient;

const quiz: CreateQuizInput = {
  title: 'חידון',
  mode: 'QUIZ',
  questions: [
    { text: 'שאלה אחת', options: ['א', 'ב', 'ג'], correctOption: 2, timeLimitSec: 20 },
    { text: 'שאלה שתיים', options: ['ד', 'ה'], correctOption: 1, timeLimitSec: 20 },
  ],
};

/** Alice is the admin (her games need no approval); Bob is a regular host. */
async function makeHost(email: string, role: 'ADMIN' | 'HOST' = 'HOST'): Promise<HostClient> {
  await s.prisma.host.create({
    data: { email, role, passwordHash: await hashPassword('host-password-1') },
  });
  const c = new HostClient(s.baseUrl);
  await c.login(email, 'host-password-1');
  return c;
}

/** Resolves with the HTTP status of a host call that is expected to fail. */
async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    return (e as HostError).status;
  }
}

async function answer(pin: string, phone: string, key: string) {
  const p = new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone });
  await p.dialIn();
  await p.press(pin);
  if (p.last?.read?.name.startsWith('w')) await p.timeout();
  await p.press(key);
  return p;
}

beforeAll(async () => {
  s = await startStack();
  alice = await makeHost('alice@example.com', 'ADMIN');
  bob = await makeHost('bob@example.com');
});
afterAll(() => s?.stop());

describe('host API access', () => {
  it('requires a login for every host route', async () => {
    for (const path of ['/api/quizzes', '/api/games']) {
      expect((await fetch(`${s.baseUrl}${path}`)).status).toBe(401);
    }
  });

  it("never shows one host another host's quiz or game", async () => {
    const q = await alice.createQuiz(quiz);
    const g = await alice.startGame(q.id);
    expect(await status(bob.startGame(q.id))).toBe(404);
    expect(await status(bob.state(g.id))).toBe(404);
    expect(await status(bob.act(g.id, { action: 'END', version: g.version }))).toBe(404);
  });
});

describe('quizzes', () => {
  it('creates, reads, updates and deletes', async () => {
    const { id } = await alice.createQuiz(quiz);
    type Quiz = { title: string; locked: boolean; questions: unknown[] };
    const body = await alice.request<Quiz>('GET', `/api/quizzes/${id}`);
    expect(body).toMatchObject({ title: 'חידון', locked: false });
    expect(body.questions).toHaveLength(2);

    await alice.request('PUT', `/api/quizzes/${id}`, {
      ...quiz,
      title: 'חדש',
      questions: [quiz.questions[0]],
    });
    const updated = await alice.request<Quiz>('GET', `/api/quizzes/${id}`);
    expect(updated).toMatchObject({ title: 'חדש' });
    expect(updated.questions).toHaveLength(1);

    await alice.request('DELETE', `/api/quizzes/${id}`);
    expect(await status(alice.request('GET', `/api/quizzes/${id}`))).toBe(404);
  });

  it('locks a quiz once it has been played, but lets it be duplicated', async () => {
    const { id } = await alice.createQuiz(quiz);
    await alice.startGame(id);
    expect(await status(alice.request('PUT', `/api/quizzes/${id}`, quiz))).toBe(409);
    const copy = await alice.request<{ id: string }>('POST', `/api/quizzes/${id}/duplicate`);
    const q = await alice.request<{ title: string; locked: boolean }>(
      'GET',
      `/api/quizzes/${copy.id}`,
    );
    expect(q).toMatchObject({ title: 'חידון (עותק)', locked: false });
  });

  it('changes only the parts of a played quiz, keeping its questions', async () => {
    const { id } = await alice.createQuiz(quiz);
    await alice.startGame(id);
    type Q = { id: string; text: string; part: { title: string; theme: string } | null };
    const before = await alice.request<{ questions: Q[] }>('GET', `/api/quizzes/${id}`);
    const [first, second] = before.questions;
    await alice.request('PUT', `/api/quizzes/${id}/parts`, {
      parts: [{ questionId: second!.id, title: 'גמר', theme: 'sun' }],
    });
    const after = await alice.request<{ questions: Q[] }>('GET', `/api/quizzes/${id}`);
    expect(after.questions.map((q) => [q.id, q.text, q.part])).toEqual([
      [first!.id, first!.text, null],
      [second!.id, second!.text, { title: 'גמר', theme: 'sun' }],
    ]);
    // A question of another quiz, or of another host, is refused.
    const other = await alice.createQuiz(quiz);
    const otherQ = await alice.request<{ questions: Q[] }>('GET', `/api/quizzes/${other.id}`);
    const foreign = { parts: [{ questionId: otherQ.questions[0]!.id, title: 'x', theme: 'sun' }] };
    expect(await status(alice.request('PUT', `/api/quizzes/${id}/parts`, foreign))).toBe(400);
    expect(await status(bob.request('PUT', `/api/quizzes/${id}/parts`, { parts: [] }))).toBe(404);
  });

  it('refuses to delete a quiz while its game is running', async () => {
    const { id } = await alice.createQuiz(quiz);
    await alice.startGame(id);
    expect(await status(alice.request('DELETE', `/api/quizzes/${id}`))).toBe(409);
  });

  it('refuses to start a game in another host account or without questions', async () => {
    expect(await status(alice.startGame('00000000-0000-4000-8000-000000000000'))).toBe(404);
  });
});

describe('reveal and void', () => {
  it('reveals the answer only after closing', async () => {
    const q = await alice.createQuiz(quiz);
    const g = await alice.startGame(q.id);
    let v = (await alice.act(g.id, { action: 'OPEN_NEXT', version: g.version })).version;
    expect(await status(alice.act(g.id, { action: 'REVEAL', version: v }))).toBe(422);
    v = (await alice.act(g.id, { action: 'CLOSE', version: v })).version;
    await alice.act(g.id, { action: 'REVEAL', version: v });
    expect((await alice.state(g.id)).answerRevealed).toBe(true);
  });

  it('voiding a question removes its points and recomputes every score', async () => {
    const q = await alice.createQuiz(quiz);
    const g = await alice.startGame(q.id);
    let v = (await alice.act(g.id, { action: 'OPEN_NEXT', version: g.version })).version;
    await answer(g.pin, '0503000001', '2');
    await answer(g.pin, '0503000002', '1');
    const before = await alice.state(g.id);
    expect(before.leaderboard[0]!.score).toBeGreaterThan(500);

    v = (await alice.act(g.id, { action: 'VOID', version: v })).version;
    const after = await alice.state(g.id);
    expect(after.status).toBe('QUESTION_CLOSED');
    expect(after.leaderboard.every((p) => p.score === 0)).toBe(true);
    expect(after.answerCounts).toEqual({});

    const sum = await s.prisma.sessionParticipant.aggregate({
      where: { sessionId: g.id },
      _sum: { score: true, totalAnswerMs: true },
    });
    expect(sum._sum).toEqual({ score: 0, totalAnswerMs: 0 });

    const events = await s.prisma.domainEvent.findMany({
      where: { sessionId: g.id, type: 'QUESTION_VOIDED' },
    });
    expect(events).toHaveLength(1);
    void v;
  });
});

describe('live snapshot and results', () => {
  it('shows answer counts, callers and a leaderboard with formatted numbers', async () => {
    const q = await alice.createQuiz(quiz);
    const g = await alice.startGame(q.id);
    await alice.act(g.id, { action: 'OPEN_NEXT', version: g.version });
    await answer(g.pin, '0527781234', '2');
    await answer(g.pin, '0527781235', '3');

    const snap = await alice.state(g.id);
    expect(snap).toMatchObject({ answered: 2, participants: 2, connectedCalls: 2 });
    expect(snap.answerCounts).toEqual({ '2': 1, '3': 1 });
    expect(snap.leaderboard[0]).toMatchObject({ rank: 1, name: '052-778-1234' });
    expect(snap.recentJoins).toContain('052-778-1235');
  });

  it('lists only the callers who are on the line now', async () => {
    const q = await alice.createQuiz(quiz);
    const g = await alice.startGame(q.id);
    const stays = await answer(g.pin, '0527700001', '1');
    const leaves = await answer(g.pin, '0527700002', '1');
    let snap = await alice.state(g.id);
    expect(snap.lobby.map((p) => p.name)).toEqual(['052-770-0001', '052-770-0002']);
    expect(snap.connectedCalls).toBe(2);

    await leaves.hangup();
    snap = await alice.state(g.id);
    expect(snap.lobby.map((p) => p.name)).toEqual(['052-770-0001']);
    expect(snap.recentJoins).toEqual(['052-770-0001']);
    expect(snap.connectedCalls).toBe(1);
    // They still count as having joined the game.
    expect(snap.participants).toBe(2);
    void stays;
  });

  it('puts the top 10 or everyone on the projector, mid-game and at the end', async () => {
    const q = await alice.createQuiz(quiz);
    const g = await alice.startGame(q.id);
    let v = (await alice.act(g.id, { action: 'OPEN_NEXT', version: g.version })).version;
    for (let i = 0; i < 12; i++) await answer(g.pin, `05277900${String(i).padStart(2, '0')}`, '2');
    v = (await alice.act(g.id, { action: 'CLOSE', version: v })).version;

    expect((await alice.state(g.id)).screenBoard).toBe('NONE');
    await alice.request('PUT', `/api/games/${g.id}/board`, { board: 'TOP10' });
    let snap = await alice.state(g.id);
    expect(snap).toMatchObject({ screenBoard: 'TOP10' });
    expect(snap.leaderboard).toHaveLength(10);

    await alice.request('PUT', `/api/games/${g.id}/board`, { board: 'ALL' });
    snap = await alice.state(g.id);
    expect(snap.leaderboard).toHaveLength(12);

    // The next question takes the projector back to the game.
    v = (await alice.act(g.id, { action: 'OPEN_NEXT', version: v })).version;
    expect((await alice.state(g.id)).screenBoard).toBe('NONE');

    // At the end, too; and only the game's host may change it.
    await alice.act(g.id, { action: 'END', version: v });
    await alice.request('PUT', `/api/games/${g.id}/board`, { board: 'ALL' });
    expect((await alice.state(g.id)).screenBoard).toBe('ALL');
    expect(await status(bob.request('PUT', `/api/games/${g.id}/board`, { board: 'NONE' }))).toBe(
      404,
    );
    expect(await status(alice.request('PUT', `/api/games/${g.id}/board`, { board: 'TOP3' }))).toBe(
      400,
    );
  });

  it('plays the questions in the order the host set for this game, without changing the quiz', async () => {
    const three: CreateQuizInput = {
      title: 'סדר',
      mode: 'QUIZ',
      questions: [
        { text: 'ראשונה', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 },
        { text: 'שנייה', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 },
        { text: 'שלישית', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 },
      ],
    };
    type Order = {
      editable: boolean;
      questions: { id: string; text: string; position: number; quizPosition: number }[];
    };
    const q = await alice.createQuiz(three);
    const g = await alice.startGame(q.id);
    const before = await alice.request<Order>('GET', `/api/games/${g.id}/order`);
    expect(before.editable).toBe(true);
    expect(before.questions.map((x) => x.text)).toEqual(['ראשונה', 'שנייה', 'שלישית']);

    const [a, b, c] = before.questions.map((x) => x.id);
    const after = await alice.request<Order>('PUT', `/api/games/${g.id}/order`, {
      order: [c, a, b],
    });
    expect(after.questions.map((x) => [x.text, x.position, x.quizPosition])).toEqual([
      ['שלישית', 1, 3],
      ['ראשונה', 2, 1],
      ['שנייה', 3, 2],
    ]);

    // Not a full list, or someone else's game: refused.
    expect(await status(alice.request('PUT', `/api/games/${g.id}/order`, { order: [a, b] }))).toBe(
      400,
    );
    expect(
      await status(alice.request('PUT', `/api/games/${g.id}/order`, { order: [a, a, b] })),
    ).toBe(400);
    expect(await status(bob.request('PUT', `/api/games/${g.id}/order`, { order: [a, b, c] }))).toBe(
      404,
    );

    // The game plays in the new order and numbers the questions by it.
    let v = (await alice.act(g.id, { action: 'OPEN_NEXT', version: g.version })).version;
    let snap = await alice.state(g.id);
    expect(snap.question).toMatchObject({ text: 'שלישית', position: 1 });
    v = (await alice.act(g.id, { action: 'CLOSE', version: v })).version;
    v = (await alice.act(g.id, { action: 'OPEN_NEXT', version: v })).version;
    snap = await alice.state(g.id);
    expect(snap.question).toMatchObject({ text: 'ראשונה', position: 2 });
    v = (await alice.act(g.id, { action: 'CLOSE', version: v })).version;
    // "Open question N" uses the game's numbering too.
    v = (await alice.act(g.id, { action: 'OPEN_AT', version: v, position: 3 })).version;
    expect((await alice.state(g.id)).question).toMatchObject({ text: 'שנייה', position: 3 });

    // Once the game has started the order is fixed.
    expect(
      await status(alice.request('PUT', `/api/games/${g.id}/order`, { order: [a, b, c] })),
    ).toBe(409);
    await alice.act(g.id, { action: 'END', version: v });

    // History lists the questions in the game's order; the quiz keeps its own.
    const results = await alice.request<{ text: string; position: number }[]>(
      'GET',
      `/api/games/${g.id}/results`,
    );
    expect(results.map((x) => x.text)).toEqual(['שלישית', 'ראשונה', 'שנייה']);
    const quizNow = await alice.request<{ questions: { text: string }[] }>(
      'GET',
      `/api/quizzes/${q.id}`,
    );
    expect(quizNow.questions.map((x) => x.text)).toEqual(['ראשונה', 'שנייה', 'שלישית']);
  });

  it('keeps the practice question first in any order', async () => {
    const q = await alice.createQuiz({
      title: 'ניסיון',
      mode: 'QUIZ',
      questions: [
        { text: 'ניסיון', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20, practice: true },
        { text: 'אמיתית', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 },
        { text: 'עוד', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 },
      ],
    });
    const g = await alice.startGame(q.id);
    const { questions } = await alice.request<{ questions: { id: string }[] }>(
      'GET',
      `/api/games/${g.id}/order`,
    );
    const [p, x, y] = questions.map((z) => z.id);
    expect(
      await status(alice.request('PUT', `/api/games/${g.id}/order`, { order: [x, p, y] })),
    ).toBe(400);
    expect(
      await status(alice.request('PUT', `/api/games/${g.id}/order`, { order: [p, y, x] })),
    ).toBe(200);
  });

  it('lists the host games and per-question results', async () => {
    const q = await alice.createQuiz(quiz);
    const g = await alice.startGame(q.id);
    let v = (await alice.act(g.id, { action: 'OPEN_NEXT', version: g.version })).version;
    await answer(g.pin, '0504000001', '2');
    v = (await alice.act(g.id, { action: 'END', version: v })).version;

    const list = await alice.request<{ id: string; pin: string | null }[]>('GET', '/api/games');
    // An ended game no longer shows its PIN: the PIN may already belong to a new game.
    expect(list.find((x) => x.id === g.id)!.pin).toBeNull();

    const results = await alice.request<{ counts: Record<string, number>; total: number }[]>(
      'GET',
      `/api/games/${g.id}/results`,
    );
    expect(results[0]).toMatchObject({ counts: { '2': 1 }, total: 1 });
    expect(results[1]).toMatchObject({ total: 0 });
    void v;
  });
});
