import { FakePhone, HostClient, type HostError } from '@klikerim/call-sim';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { startStack, TOKEN, type Stack } from './stack';

/**
 * "Who sees and changes what", checked at the API without any screen: the admin, two hosts, a
 * blocked host and a visitor. The table is in system-plan.md.
 */
let s: Stack;
let admin: HostClient;
let dina: HostClient;
let rina: HostClient;
let dinaId: string;
let visitor: HostClient;

const QUIZ = {
  title: 'חידון',
  mode: 'QUIZ' as const,
  questions: [{ text: 'שאלה', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 }],
};
const ID = '00000000-0000-4000-8000-000000000000';

interface Row {
  id: string;
  displayName: string | null;
  hasRecording: boolean;
  blocked: boolean;
}

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    return (e as HostError).status;
  }
}

async function makeHost(email: string, role: 'ADMIN' | 'HOST', ip: string) {
  const h = await s.prisma.host.create({
    data: { email, role, passwordHash: await hashPassword('host-password-1') },
  });
  const c = new HostClient(s.baseUrl);
  await c.login(email, 'host-password-1', ip);
  return { c, id: h.id };
}

const add = (host: HostClient, phone: string, name: string, gameId?: string) =>
  host.request<{ id: string }>('POST', '/api/callers', { phone, name, gameId });
/** On the host's list without a name of their own. */
async function addUnnamed(host: HostClient, phone: string, gameId?: string) {
  const { id } = await add(host, phone, 'x', gameId);
  await host.request('PATCH', `/api/callers/${id}`, { displayName: '' });
}
const seen = async (host: HostClient, id: string) =>
  (await host.request<Row[]>('GET', '/api/callers')).find((r) => r.id === id);
async function game(host: HostClient, approve = true) {
  const q = await host.createQuiz(QUIZ);
  const g = await host.startGame(q.id);
  if (approve) await admin.request('POST', `/api/admin/games/${g.id}/approve`);
  // The code is told only once the game is approved.
  return { ...g, pin: approve ? (await host.state(g.id)).pin : g.pin, quizId: q.id };
}
async function call(phone: string, pin: string) {
  const p = new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone });
  await p.dial();
  await p.press(pin);
}

beforeAll(async () => {
  s = await startStack();
  admin = (await makeHost('admin@example.com', 'ADMIN', '10.8.0.1')).c;
  ({ c: dina, id: dinaId } = await makeHost('dina@example.com', 'HOST', '10.8.0.2'));
  rina = (await makeHost('rina@example.com', 'HOST', '10.8.0.3')).c;
  visitor = new HostClient(s.baseUrl);
});
afterAll(async () => {
  await s?.stop();
});

describe('who gets in', () => {
  it('a visitor reads and changes nothing', async () => {
    const calls: [string, string][] = [
      ['GET', '/api/auth/me'],
      ['GET', '/api/quizzes'],
      ['POST', '/api/quizzes'],
      ['DELETE', `/api/quizzes/${ID}`],
      ['GET', '/api/games'],
      ['GET', `/api/games/${ID}`],
      ['POST', `/api/games/${ID}/actions`],
      ['GET', '/api/callers'],
      ['POST', '/api/callers'],
      ['DELETE', `/api/callers/${ID}`],
      ['GET', '/api/admin/users'],
      ['DELETE', `/api/admin/users/${ID}`],
      ['DELETE', `/api/admin/games/${ID}`],
    ];
    for (const [m, path] of calls) {
      expect([m, path, await status(visitor.request(m, path))]).toEqual([m, path, 401]);
    }
  });

  it('a host reaches nothing of the admin', async () => {
    const calls: [string, string, object?][] = [
      ['GET', '/api/admin/summary'],
      ['GET', '/api/admin/users'],
      ['POST', '/api/admin/users', {}],
      ['POST', `/api/admin/users/${ID}/block`],
      ['POST', `/api/admin/users/${ID}/password`, {}],
      ['PUT', `/api/admin/users/${ID}/name`, {}],
      ['DELETE', `/api/admin/users/${ID}`],
      ['GET', '/api/admin/games'],
      ['POST', `/api/admin/games/${ID}/approve`],
      ['DELETE', `/api/admin/games/${ID}`],
      ['PUT', '/api/admin/contact', {}],
    ];
    for (const [m, path, body] of calls) {
      expect([m, path, await status(dina.request(m, path, body))]).toEqual([m, path, 403]);
    }
  });

  it('a blocked account is told it has no access, on every request', async () => {
    await admin.request('POST', `/api/admin/users/${dinaId}/block`);
    const res = await dina.raw('GET', '/api/quizzes');
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: 'BLOCKED' });
    await admin.request('POST', `/api/admin/users/${dinaId}/unblock`);
    await dina.login('dina@example.com', 'host-password-1', '10.8.0.4');
  });
});

describe('quizzes and games', () => {
  it("another host's are not found; the admin sees them", async () => {
    const g = await game(dina);
    expect(await status(rina.request('GET', `/api/quizzes/${g.quizId}`))).toBe(404);
    expect(await status(rina.request('PUT', `/api/quizzes/${g.quizId}`, QUIZ))).toBe(404);
    expect(await status(rina.request('DELETE', `/api/quizzes/${g.quizId}`))).toBe(404);
    expect(await status(rina.request('GET', `/api/games/${g.id}`))).toBe(404);
    expect(await status(rina.request('GET', `/api/games/${g.id}/results`))).toBe(404);
    expect(
      await status(
        rina.request('POST', `/api/games/${g.id}/actions`, { action: 'END', version: 0 }),
      ),
    ).toBe(404);
    expect(await status(admin.request('GET', `/api/quizzes/${g.quizId}`))).toBe(200);
    expect(await status(admin.request('GET', `/api/games/${g.id}/results`))).toBe(200);
  });
});

describe('callers', () => {
  it("a host's name for a caller stays on their own list", async () => {
    const { id } = await add(dina, '0528700001', 'רות');
    await addUnnamed(rina, '0528700001');
    expect((await seen(rina, id))?.displayName).toBeNull();
    await dina.request('PATCH', `/api/callers/${id}`, { displayName: 'רות כהן' });
    await add(dina, '0528700001', 'רות לוי');
    expect((await seen(dina, id))?.displayName).toBe('רות לוי');
    expect((await seen(rina, id))?.displayName).toBeNull();
    // The admin sees every list, so also a name only a host gave.
    expect((await seen(admin, id))?.displayName).toBe('רות לוי');
    const g = await game(rina);
    await call('0528700001', g.pin);
    expect((await rina.state(g.id)).lobby[0]!.name).toBe('052-870-0001');
    // The admin's name is the default for whoever has none of their own.
    await admin.request('PATCH', `/api/callers/${id}`, { displayName: 'רות המנהלת' });
    expect((await seen(rina, id))?.displayName).toBe('רות המנהלת');
  });

  it('typing a number shows no recording or block, and gives no power, until they call', async () => {
    const phone = '0528700002';
    const { id } = await add(dina, phone, 'שרה');
    const hash = (await s.prisma.participant.findUniqueOrThrow({ where: { id } })).phoneHash!;
    await s.prisma.participant.update({ where: { id }, data: { nameAudioPath: 'x/a.wav' } });

    const g = await game(rina);
    await addUnnamed(rina, phone, g.id); // by hand, into an approved game
    await admin.request('POST', `/api/callers/${id}/block`, {});
    expect(await seen(rina, id)).toMatchObject({ hasRecording: false, blocked: false });
    expect(await seen(admin, id)).toMatchObject({ hasRecording: true, blocked: true });
    const st = await rina.state(g.id);
    expect(st.lobby[0]).toMatchObject({ hasRecording: false });
    expect(st.leaderboard[0]).toMatchObject({ hasRecording: false });
    expect((await rina.raw('GET', `/api/callers/${id}/name.wav`)).status).toBe(404);
    expect(await status(rina.request('DELETE', `/api/callers/${id}/block`))).toBe(403);

    // Deleting takes them off Rina's list and game only.
    expect(await status(rina.request('DELETE', `/api/callers/${id}`))).toBe(200);
    expect(await seen(rina, id)).toBeUndefined();
    expect(await seen(dina, id)).toBeDefined();
    expect((await rina.state(g.id)).lobby).toEqual([]);

    // Once they really call, they are Rina's player.
    await s.prisma.blockedNumber.deleteMany({ where: { phoneHash: hash } });
    await call(phone, g.pin);
    expect(await seen(rina, id)).toMatchObject({ hasRecording: true, blocked: false });
    expect(await status(rina.request('POST', `/api/callers/${id}/block`, {}))).toBe(200);
    expect(await seen(rina, id)).toMatchObject({ blocked: true });
  });
});
