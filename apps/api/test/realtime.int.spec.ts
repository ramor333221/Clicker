import { FakePhone, HostClient, type GameSnapshot } from '@klikerim/call-sim';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { startStack, TOKEN, type Stack } from './stack';

let s: Stack;
let host: HostClient;
let cookie = '';
const sockets: Socket[] = [];

beforeAll(async () => {
  s = await startStack();
  await s.prisma.host.create({
    data: {
      email: 'rt@example.com',
      role: 'ADMIN',
      passwordHash: await hashPassword('rt-password-123'),
    },
  });
  const res = await fetch(`${s.baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'rt@example.com', password: 'rt-password-123' }),
  });
  cookie = res.headers.getSetCookie()[0]!.split(';')[0]!;
  host = new HostClient(s.baseUrl);
  await host.login('rt@example.com', 'rt-password-123');
});
afterEach(() => {
  for (const so of sockets.splice(0)) so.disconnect();
});
afterAll(() => s?.stop());

function connect(withCookie = cookie): Socket {
  const so = io(s.baseUrl, {
    path: '/ws/socket.io',
    transports: ['websocket'],
    extraHeaders: withCookie ? { cookie: withCookie } : {},
    reconnection: false,
  });
  sockets.push(so);
  return so;
}

/** Waits for the first 'game' event that satisfies `test`. */
function nextGame(
  so: Socket,
  test: (g: GameSnapshot) => boolean,
  ms = 3_000,
): Promise<GameSnapshot> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('no matching game update')), ms);
    so.on('game', (g: GameSnapshot) => {
      if (test(g)) {
        clearTimeout(t);
        resolve(g);
      }
    });
  });
}

async function newGame() {
  const q = await host.createQuiz({
    title: 'חי',
    mode: 'QUIZ',
    questions: [{ text: 'שאלה', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 }],
  });
  return host.startGame(q.id);
}

describe('live updates over Socket.IO', () => {
  it('sends the current state on watch, then each change after it commits', async () => {
    const g = await newGame();
    const so = connect();
    const first = nextGame(so, (x) => x.id === g.id);
    const ack = await so.emitWithAck('watch', { gameId: g.id });
    expect(ack).toEqual({ ok: true });
    expect((await first).status).toBe('LOBBY');

    const joined = nextGame(so, (x) => x.participants === 1);
    const p = new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone: '0505000001' });
    await p.dialIn();
    await p.press(g.pin);
    const afterJoin = await joined;
    expect(afterJoin.recentJoins).toEqual(['050-500-0001']);

    const opened = nextGame(so, (x) => x.status === 'QUESTION_OPEN');
    await host.act(g.id, { action: 'OPEN_NEXT', version: g.version });
    expect((await opened).question?.text).toBe('שאלה');
  });

  it('batches a burst of answers into few updates', async () => {
    const g = await newGame();
    const so = connect();
    await so.emitWithAck('watch', { gameId: g.id });
    const phones = Array.from(
      { length: 12 },
      (_, i) =>
        new FakePhone({
          baseUrl: s.baseUrl,
          token: TOKEN,
          phone: `05060000${String(i).padStart(2, '0')}`,
        }),
    );
    let updates = 0;
    so.on('game', () => updates++);
    const allIn = nextGame(so, (x) => x.participants === 12);
    await Promise.all(
      phones.map(async (p) => {
        await p.dialIn();
        await p.press(g.pin);
      }),
    );
    await allIn;
    expect(updates).toBeLessThan(12);
  });

  it('refuses a socket without a valid session', async () => {
    const so = connect('klk_session=forged');
    await new Promise<void>((resolve) => so.on('disconnect', () => resolve()));
    expect(so.connected).toBe(false);
  });

  it("refuses to watch another host's game", async () => {
    const other = await s.prisma.host.create({
      data: { email: 'x@example.com', passwordHash: 'x' },
    });
    const q = await s.prisma.quiz.create({ data: { hostId: other.id, title: 't', mode: 'QUIZ' } });
    const g = await s.prisma.gameSession.create({ data: { quizId: q.id, pin: '777777' } });
    // As a regular host: the admin may watch every game.
    await s.prisma.host.update({ where: { email: 'rt@example.com' }, data: { role: 'HOST' } });
    try {
      const so = connect();
      expect(await so.emitWithAck('watch', { gameId: g.id })).toEqual({ error: 'not_found' });
      const admin = await s.prisma.host.update({
        where: { email: 'rt@example.com' },
        data: { role: 'ADMIN' },
      });
      expect(admin.role).toBe('ADMIN');
      const so2 = connect();
      expect(await so2.emitWithAck('watch', { gameId: g.id })).toEqual({ ok: true });
    } finally {
      await s.prisma.host.update({ where: { email: 'rt@example.com' }, data: { role: 'ADMIN' } });
    }
  });
});
