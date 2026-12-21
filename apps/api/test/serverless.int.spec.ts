import { FakePhone, HostClient, playCaller } from '@klikerim/call-sim';
import { prompts as he } from '@klikerim/domain';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { RETRY_WINDOW_MS, startStack, TOKEN, type Stack } from './stack';

/**
 * The Vercel function: the exported handler, served exactly as Vercel calls it, against a real
 * database. A whole game runs through it, and there is no socket server.
 */
let s: Stack;
let server: Server;
let url: string;

beforeAll(async () => {
  s = await startStack({ RUNTIME: 'serverless', LOG_LEVEL: 'fatal' });
  const { default: handler } = await import('../src/serverless');
  server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  await s.prisma.host.create({
    data: {
      email: 'v@example.com',
      role: 'ADMIN',
      passwordHash: await hashPassword('host-password-1'),
    },
  });
});
afterAll(async () => {
  await new Promise((r) => server?.close(r));
  await s?.stop();
});

describe('serverless handler', () => {
  it('reports ready and serves no socket endpoint', async () => {
    expect(await (await fetch(`${url}/ready`)).json()).toEqual({ status: 'ready' });
    const ws = await fetch(`${url}/ws/socket.io/?EIO=4&transport=polling`);
    expect(ws.status).toBe(404);
  });

  it('runs a whole game: the host over the API, callers by phone', async () => {
    const host = new HostClient(url);
    await host.login('v@example.com', 'host-password-1');
    const quiz = await host.createQuiz({
      title: 'חידון',
      mode: 'QUIZ',
      questions: [{ text: 'שאלה', options: ['א', 'ב'], correctOption: 2, timeLimitSec: 20 }],
    });
    const game = await host.startGame(quiz.id);
    const callers = ['0521000001', '0521000002'].map((n) =>
      playCaller(new FakePhone({ baseUrl: url, token: TOKEN, phone: n }), game.pin, () => '2', {
        pollMs: 50,
        playbackMs: RETRY_WINDOW_MS + 50,
      }),
    );
    let version = game.version;
    while ((await host.state(game.id)).connectedCalls < 2)
      await new Promise((r) => setTimeout(r, 50));
    version = (await host.act(game.id, { action: 'OPEN_NEXT', version })).version;
    while ((await host.state(game.id)).answered < 2) await new Promise((r) => setTimeout(r, 50));
    version = (await host.act(game.id, { action: 'CLOSE', version })).version;
    await host.act(game.id, { action: 'END', version });

    const phones = await Promise.all(callers);
    for (const p of phones) expect(p.transcript.join(' ')).toContain(he.answerReceived);
    const state = await host.state(game.id);
    expect(state.leaderboard).toHaveLength(2);
    expect(state.leaderboard.every((r) => r.score > 0)).toBe(true);
  });
});
