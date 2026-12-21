import { FakePhone, HostClient, HostError } from '@klikerim/call-sim';
import { prompts as he } from '@klikerim/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { startStack, TOKEN, type Stack } from './stack';

/** The admin: approves accounts and each game a host opens (for 30 days), and sees everything. */
let s: Stack;
let admin: HostClient;
let dina: HostClient;
let dinaId: string;
let phoneN = 0;
/** A fresh client address for each login and sign-up, under the per-address limits. */
const ip = () => `10.9.${phoneN++}.1`;

const QUIZ = {
  title: 'חידון של דינה',
  mode: 'QUIZ' as const,
  questions: [{ text: 'שאלה', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 }],
};

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    return (e as HostError).status;
  }
}

async function body(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return '';
  } catch (e) {
    return (e as HostError).message;
  }
}

function post(path: string, json: unknown) {
  return fetch(`${s.baseUrl}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip() },
    body: JSON.stringify(json),
  });
}

/** A caller dials and enters the PIN; returns what they heard last. */
async function dialPin(pin: string): Promise<string> {
  const p = new FakePhone({
    baseUrl: s.baseUrl,
    token: TOKEN,
    phone: `05290${String(1000 + phoneN++).padStart(5, '0')}`,
  });
  await p.dialIn();
  if (!p.last?.hangup) await p.press(pin);
  return p.heard;
}

async function makeHost(email: string, role: 'ADMIN' | 'HOST') {
  const h = await s.prisma.host.create({
    data: { email, role, passwordHash: await hashPassword('host-password-1') },
  });
  const c = new HostClient(s.baseUrl);
  await c.login(email, 'host-password-1', ip());
  return { c, id: h.id };
}

async function dinaGame() {
  const q = await dina.createQuiz(QUIZ);
  const g = await dina.startGame(q.id);
  // The code is not told until the admin approves: here it is read from the database.
  const { pin } = await s.prisma.gameSession.findUniqueOrThrow({ where: { id: g.id } });
  return { ...g, shownPin: g.pin as string | null, pin };
}

/** The code as the host's games list shows it. */
async function listedPin(id: string) {
  const all = await dina.request<{ id: string; pin: string | null }[]>('GET', '/api/games');
  return all.find((x) => x.id === id)!.pin;
}

beforeAll(async () => {
  s = await startStack();
  admin = (await makeHost('admin@example.com', 'ADMIN')).c;
  const d = await makeHost('dina@example.com', 'HOST');
  dina = d.c;
  dinaId = d.id;
});
afterAll(() => s?.stop());

describe('joining', () => {
  it('anyone signs up and is in at once, but a game still waits for the admin', async () => {
    const form = { name: 'יוסי', email: 'Yossi@Example.com', password: 'yossi-password-1' };
    const res = await post('/api/auth/signup', form);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ email: 'yossi@example.com', name: 'יוסי', isAdmin: false });
    const cookie = res.headers.getSetCookie()[0]?.split(';')[0] ?? '';
    const me = await fetch(`${s.baseUrl}/api/auth/me`, { headers: { cookie } });
    expect(me.status).toBe(200);
    expect((await post('/api/auth/signup', form)).status).toBe(409);

    const yossi = new HostClient(s.baseUrl);
    await yossi.login('yossi@example.com', 'yossi-password-1', ip());
    const q = await yossi.createQuiz(QUIZ);
    const g = await yossi.startGame(q.id);
    expect(await yossi.state(g.id)).toMatchObject({ approval: 'PENDING' });
    const sum = await admin.request<{ pendingUsers: number; pendingGames: number }>(
      'GET',
      '/api/admin/summary',
    );
    expect(sum).toMatchObject({ pendingUsers: 0, pendingGames: 1 });
    await s.prisma.host.delete({ where: { email: 'yossi@example.com' } });
  });

  it('a new account cannot block or erase a caller other people know', async () => {
    const phone = '0529998877';
    const known = await dina.request<{ id: string }>('POST', '/api/callers', {
      phone,
      name: 'רות',
    });
    const eve = (await makeHost('eve@example.com', 'HOST')).c;
    const listed = await eve.request<{ id: string }>('POST', '/api/callers', { phone, name: 'x' });
    expect(listed.id).toBe(known.id);
    // Nor by putting the number into a game the admin has not approved.
    const q = await eve.createQuiz(QUIZ);
    const waiting = await eve.startGame(q.id);
    await s.prisma.sessionParticipant.create({
      data: { sessionId: waiting.id, participantId: known.id },
    });
    expect(await status(eve.request('POST', `/api/callers/${known.id}/block`, {}))).toBe(403);
    expect(await status(eve.request('DELETE', `/api/callers/${known.id}/block`))).toBe(403);
    expect(await status(eve.request('DELETE', `/api/callers/${known.id}`))).toBe(200);
    const p = await s.prisma.participant.findUniqueOrThrow({
      where: { id: known.id },
      include: { lists: true },
    });
    expect(p.forgottenAt).toBeNull();
    expect(p.phoneHash).not.toBeNull();
    expect(p.lists.map((l) => l.hostId)).toEqual([dinaId]);
  });

  it('the admin adds an account that is active at once', async () => {
    const { id } = await admin.request<{ id: string }>('POST', '/api/admin/users', {
      name: 'רחל',
      email: 'rachel@example.com',
      password: 'rachel-password-1',
    });
    expect(id).toBeTruthy();
    const c = new HostClient(s.baseUrl);
    await c.login('rachel@example.com', 'rachel-password-1', ip());
    expect(await c.request<{ isAdmin: boolean }>('GET', '/api/auth/me')).toMatchObject({
      isAdmin: false,
    });
  });

  it('only the admin reaches the admin API and switches safe mode', async () => {
    expect(await status(dina.request('GET', '/api/admin/users'))).toBe(403);
    expect(await status(dina.request('GET', '/api/admin/summary'))).toBe(403);
    expect(await status(dina.request('PUT', '/api/system/safe-mode', { on: true }))).toBe(403);
    expect(await dina.request('GET', '/api/system/safe-mode')).toEqual({ on: false });
  });
});

describe('opening a game', () => {
  it('waits for the admin: no running, no callers, until approved for 30 days', async () => {
    const g = await dinaGame();
    const st = await dina.state(g.id);
    expect(st).toMatchObject({ approval: 'PENDING', approvedUntil: null, pin: null });
    expect(g.shownPin).toBeNull();
    expect(await listedPin(g.id)).toBeNull();

    expect(await body(dina.act(g.id, { action: 'OPEN_NEXT', version: g.version }))).toContain(
      'AWAITING_APPROVAL',
    );
    expect(await dialPin(g.pin)).not.toContain(he.joined);
    expect(
      (await admin.request<{ pendingGames: number }>('GET', '/api/admin/summary')).pendingGames,
    ).toBeGreaterThanOrEqual(1);

    const before = Date.now();
    const { approvedUntil } = await admin.request<{ approvedUntil: string }>(
      'POST',
      `/api/admin/games/${g.id}/approve`,
    );
    const days = (new Date(approvedUntil).getTime() - before) / 86_400_000;
    expect(days).toBeGreaterThan(29.99);
    expect(days).toBeLessThan(30.01);

    expect(await dina.state(g.id)).toMatchObject({ pin: g.pin });
    expect(await listedPin(g.id)).toBe(g.pin);
    expect(await dialPin(g.pin)).toContain(he.joined);
    const v = (await dina.state(g.id)).version;
    expect((await dina.act(g.id, { action: 'OPEN_NEXT', version: v })).status).toBe(
      'QUESTION_OPEN',
    );
  });

  it('stops when the 30 days run out, until the admin renews', async () => {
    const g = await dinaGame();
    await admin.request('POST', `/api/admin/games/${g.id}/approve`);
    await s.prisma.gameSession.update({
      where: { id: g.id },
      data: { approvedUntil: new Date(Date.now() - 1000) },
    });
    let v = (await dina.state(g.id)).version;
    expect(await body(dina.act(g.id, { action: 'OPEN_NEXT', version: v }))).toContain(
      'APPROVAL_EXPIRED',
    );
    expect(await dialPin(g.pin)).not.toContain(he.joined);

    const list = await admin.request<{ id: string; expired: boolean }[]>('GET', '/api/admin/games');
    expect(list.find((x) => x.id === g.id)).toMatchObject({ expired: true });

    await admin.request('POST', `/api/admin/games/${g.id}/approve`);
    v = (await dina.state(g.id)).version;
    await dina.act(g.id, { action: 'OPEN_NEXT', version: v });
  });

  it('starting over: a quiz approved in the last 30 days opens again at once, until the same date', async () => {
    const q = await dina.createQuiz(QUIZ);
    const first = await dina.startGame(q.id);
    const { approvedUntil } = await admin.request<{ approvedUntil: string }>(
      'POST',
      `/api/admin/games/${first.id}/approve`,
    );
    await dina.act(first.id, { action: 'END', version: (await dina.state(first.id)).version });

    const again = await dina.startGame(q.id);
    expect(await dina.state(again.id)).toMatchObject({ approval: 'APPROVED', approvedUntil });
    expect(await dialPin(again.pin)).toContain(he.joined);
    await dina.act(again.id, { action: 'OPEN_NEXT', version: again.version });

    // Once those 30 days are over, a new game waits for the admin again.
    await s.prisma.gameSession.updateMany({
      where: { quizId: q.id },
      data: { approvedUntil: new Date(Date.now() - 1000) },
    });
    const later = await dina.startGame(q.id);
    expect(await dina.state(later.id)).toMatchObject({ approval: 'PENDING' });
  });

  it('a refused game ends at once', async () => {
    const g = await dinaGame();
    await admin.request('POST', `/api/admin/games/${g.id}/reject`);
    expect(await dina.state(g.id)).toMatchObject({ status: 'ENDED', approval: 'REJECTED' });
    expect(await dialPin(g.pin)).not.toContain(he.joined);
  });

  it('the host may still end a game that waits', async () => {
    const g = await dinaGame();
    const r = await dina.act(g.id, { action: 'END', version: g.version });
    expect(r.status).toBe('ENDED');
  });

  it("the admin's own games need no approval", async () => {
    const q = await admin.createQuiz(QUIZ);
    const g = await admin.startGame(q.id);
    expect(await admin.state(g.id)).toMatchObject({ approval: 'APPROVED', approvedUntil: null });
    await admin.act(g.id, { action: 'OPEN_NEXT', version: g.version });
    await admin.act(g.id, { action: 'END', version: g.version + 1 });
  });
});

describe('admin powers', () => {
  it("sees and runs every host's quizzes, games and callers", async () => {
    const g = await dinaGame();
    await admin.request('POST', `/api/admin/games/${g.id}/approve`);
    await dialPin(g.pin);

    const quizzes = await admin.request<{ owner: string | null }[]>('GET', '/api/quizzes');
    expect(quizzes.some((q) => q.owner === 'dina@example.com')).toBe(true);
    const games = await admin.request<{ id: string; owner: string | null }[]>('GET', '/api/games');
    expect(games.find((x) => x.id === g.id)?.owner).toBe('dina@example.com');

    const v = (await admin.state(g.id)).version;
    await admin.act(g.id, { action: 'OPEN_NEXT', version: v });
    expect((await admin.request<unknown[]>('GET', '/api/callers')).length).toBeGreaterThan(0);

    // Dina still sees only her own.
    const own = await dina.request<{ owner: string | null }[]>('GET', '/api/quizzes');
    expect(own.every((q) => q.owner === null)).toBe(true);
  });

  it('a blocked host is out at once and their running games end', async () => {
    const g = await dinaGame();
    await admin.request('POST', `/api/admin/games/${g.id}/approve`);
    await admin.request('POST', `/api/admin/users/${dinaId}/block`);

    expect(await status(dina.request('GET', '/api/quizzes'))).toBe(401);
    const res = await post('/api/auth/login', {
      email: 'dina@example.com',
      password: 'host-password-1',
    });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: 'BLOCKED' });
    expect(await admin.state(g.id)).toMatchObject({ status: 'ENDED' });

    await admin.request('POST', `/api/admin/users/${dinaId}/unblock`);
    await dina.login('dina@example.com', 'host-password-1', ip());
    expect(await status(dina.request('GET', '/api/quizzes'))).toBe(200);
  });

  it('cannot block or delete an admin account', async () => {
    const me = await s.prisma.host.findUniqueOrThrow({ where: { email: 'admin@example.com' } });
    expect(await status(admin.request('POST', `/api/admin/users/${me.id}/block`))).toBe(400);
    expect(await status(admin.request('DELETE', `/api/admin/users/${me.id}`))).toBe(400);
  });

  it('names: each person renames themselves; the admin renames hosts, not other admins', async () => {
    const { c, id } = await makeHost('noname@example.com', 'HOST');
    expect((await c.request('GET', '/api/auth/me')) as { name: string | null }).toMatchObject({
      name: null,
    });
    const me = await c.request('PUT', '/api/auth/me/name', { name: '  שרה  ' });
    expect(me).toMatchObject({ name: 'שרה', email: 'noname@example.com' });
    expect(await status(c.request('PUT', '/api/auth/me/name', { name: 'x' }))).toBe(400);

    await admin.request('PUT', `/api/admin/users/${id}/name`, { name: 'שרה לוי' });
    expect(await s.prisma.host.findUniqueOrThrow({ where: { id } })).toMatchObject({
      name: 'שרה לוי',
    });
    expect(await status(c.request('PUT', `/api/admin/users/${id}/name`, { name: 'אני' }))).toBe(
      403,
    );

    const self = await s.prisma.host.findUniqueOrThrow({ where: { email: 'admin@example.com' } });
    await admin.request('PUT', `/api/admin/users/${self.id}/name`, { name: 'admin' });
    expect(await admin.request('GET', '/api/auth/me')).toMatchObject({ name: 'admin' });
    const other = await makeHost('admin2@example.com', 'ADMIN');
    expect(
      await status(admin.request('PUT', `/api/admin/users/${other.id}/name`, { name: 'בוס' })),
    ).toBe(400);
  });

  it('resets a password and deletes an account with its quizzes', async () => {
    const { c, id } = await makeHost('gone@example.com', 'HOST');
    await c.createQuiz(QUIZ);
    await admin.request('POST', `/api/admin/users/${id}/password`, { password: 'new-password-99' });
    await c.login('gone@example.com', 'new-password-99', ip());

    await admin.request('DELETE', `/api/admin/users/${id}`);
    expect(await s.prisma.host.count({ where: { id } })).toBe(0);
    expect(await s.prisma.quiz.count({ where: { hostId: id } })).toBe(0);
    expect(await status(c.request('GET', '/api/quizzes'))).toBe(401);
  });

  it('deletes any game, running or ended, with its answers; others may not', async () => {
    const g = await dinaGame();
    await admin.request('POST', `/api/admin/games/${g.id}/approve`);
    await dialPin(g.pin);
    expect(await status(dina.request('DELETE', `/api/admin/games/${g.id}`))).toBe(403);

    await admin.request('DELETE', `/api/admin/games/${g.id}`);
    expect(await s.prisma.gameSession.count({ where: { id: g.id } })).toBe(0);
    expect(await s.prisma.sessionParticipant.count({ where: { sessionId: g.id } })).toBe(0);
    expect(await status(dina.state(g.id))).toBe(404);
    expect(
      await s.prisma.domainEvent.count({
        where: { type: 'GAME_DELETED', payload: { path: ['gameId'], equals: g.id } },
      }),
    ).toBe(1);
  });

  it("shows the admin's contact and the dial number to anyone", async () => {
    await admin.request('PUT', '/api/admin/contact', { phone: '054-841-7303' });
    expect(await status(dina.request('PUT', '/api/admin/contact', { phone: '1' }))).toBe(403);
    // The answer is cached for a minute; a fresh read comes from a new stack, so read the row.
    const row = await s.prisma.host.findUniqueOrThrow({ where: { email: 'admin@example.com' } });
    expect(row.phone).toBe('054-841-7303');

    const res = await fetch(`${s.baseUrl}/api/public/info`);
    expect(res.status).toBe(200);
    const info = (await res.json()) as {
      contact: { email: string } | null;
      dialNumber: string | null;
    };
    expect(info.contact?.email).toBe('admin@example.com');
    expect(info).toHaveProperty('dialNumber');
  });
});
