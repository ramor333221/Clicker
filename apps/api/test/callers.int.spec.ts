import { FakePhone, HostClient, HostError } from '@klikerim/call-sim';
import type { CreateQuizInput } from '@klikerim/contracts';
import { prompts as he } from '@klikerim/domain';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { playback, startStack, TOKEN, type Stack } from './stack';

/**
 * Callers (registration, names, recordings, deletion) and the host's recovery tools
 * (resume from question N, score integrity), with a fake Yemot web API for the recordings.
 */
let s: Stack;
let alice: HostClient;
let bob: HostClient;

// --- A fake Yemot web API: serves and deletes recordings for system 123, password pw. ---
const AUDIO = Buffer.from('RIFF....WAVEfmt fake-name-audio');
const stored = new Set<string>();
const deleted: string[] = [];
let yemot: Server;

function startFakeYemot(): Promise<string> {
  yemot = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const json = (body: object) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(body));
    };
    if (url.searchParams.get('token') !== '123:pw') return json({ responseStatus: 'ERROR' });
    if (url.pathname.endsWith('/DownloadFile')) {
      const path = url.searchParams.get('path') ?? '';
      if (!stored.has(path)) return json({ responseStatus: 'ERROR', message: 'not found' });
      res.setHeader('content-type', 'audio/wav');
      return res.end(AUDIO);
    }
    if (url.pathname.endsWith('/FileAction') && url.searchParams.get('action') === 'delete') {
      const what = url.searchParams.get('what') ?? '';
      stored.delete(what);
      deleted.push(what);
      return json({ responseStatus: 'OK' });
    }
    res.statusCode = 404;
    res.end();
  });
  return new Promise((resolve) =>
    yemot.listen(0, '127.0.0.1', () =>
      resolve(`http://127.0.0.1:${(yemot.address() as AddressInfo).port}/ym/api`),
    ),
  );
}

const quiz: CreateQuizInput = {
  title: 'חידון',
  mode: 'QUIZ',
  questions: [
    { text: 'שאלה אחת', options: ['א', 'ב', 'ג'], correctOption: 2, timeLimitSec: 20 },
    { text: 'שאלה שתיים', options: ['ד', 'ה'], correctOption: 1, timeLimitSec: 20 },
  ],
};

async function makeHost(email: string): Promise<HostClient> {
  await s.prisma.host.create({
    data: { email, passwordHash: await hashPassword('host-password-1') },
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

const phone = (n: string) => new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone: n });

/** A new caller: records a name (stored on the fake Yemot), joins by PIN and waits. */
async function join(n: string, pin: string): Promise<FakePhone> {
  const p = phone(n);
  await p.dial();
  if (p.last?.read?.record) {
    const r = p.last.read.record;
    stored.add(`ivr2:/${r.folder}/${r.file}.wav`);
    await p.record();
  }
  await p.press(pin);
  return p;
}

/** From the waiting room (or a rejoin): hears the open question and presses `key`. */
async function answer(p: FakePhone, key: string): Promise<void> {
  if (p.last?.read?.name.startsWith('w')) await p.timeout();
  await playback();
  await p.continue();
  await p.press(key);
}

async function newGame(host = alice) {
  const q = await host.createQuiz(quiz);
  return host.startGame(q.id);
}

/** Runs a host action at the game's current version. */
async function act(id: string, action: string, extra: object = {}) {
  const g = await alice.state(id);
  return alice.act(id, { action, version: g.version, ...extra } as never);
}

beforeAll(async () => {
  const yemotUrl = await startFakeYemot();
  s = await startStack({ YEMOT_API_URL: yemotUrl, YEMOT_SYSTEM: '123', YEMOT_PASSWORD: 'pw' });
  alice = await makeHost('alice@example.com');
  bob = await makeHost('bob@example.com');
});
afterAll(async () => {
  await s?.stop();
  yemot?.close();
});

interface Caller {
  id: string;
  displayName: string | null;
  phone: string | null;
  hasRecording: boolean;
  games: number;
}

describe('callers', () => {
  it("lists the callers of the host's games, and only those", async () => {
    const g = await newGame();
    await join('0528000001', g.pin);
    const list = await alice.request<Caller[]>('GET', '/api/callers');
    expect(list).toContainEqual(
      expect.objectContaining({
        phone: '052-800-0001',
        hasRecording: true,
        games: 1,
        displayName: null,
      }),
    );
    expect(await bob.request<Caller[]>('GET', '/api/callers')).toEqual([]);
    const id = list.find((c) => c.phone === '052-800-0001')!.id;
    expect(await status(bob.request('PATCH', `/api/callers/${id}`, { displayName: 'x' }))).toBe(
      404,
    );
  });

  it('shows the name the host types, on the list and on the leaderboard', async () => {
    const g = await newGame();
    await join('0528000002', g.pin);
    const id = (await alice.request<Caller[]>('GET', '/api/callers')).find(
      (c) => c.phone === '052-800-0002',
    )!.id;

    const named = await alice.request<Caller>('PATCH', `/api/callers/${id}`, {
      displayName: '  יוסי כהן ',
    });
    expect(named.displayName).toBe('יוסי כהן');
    expect((await alice.state(g.id)).leaderboard.find((r) => r.participantId === id)?.name).toBe(
      'יוסי כהן',
    );

    await alice.request('PATCH', `/api/callers/${id}`, { displayName: '' });
    expect((await alice.state(g.id)).leaderboard.find((r) => r.participantId === id)?.name).toBe(
      '052-800-0002',
    );
    expect(
      await status(alice.request('PATCH', `/api/callers/${id}`, { displayName: 'x'.repeat(41) })),
    ).toBe(400);
  });

  it("plays a caller's recorded name, fetched from Yemot", async () => {
    const g = await newGame();
    await join('0528000003', g.pin);
    const row = (await alice.state(g.id)).leaderboard[0]!;
    expect(row.hasRecording).toBe(true);
    const res = await alice.raw('GET', `/api/callers/${row.participantId}/name.wav`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    expect(Buffer.from(await res.arrayBuffer())).toEqual(AUDIO);
  });

  it('answers 404 when Yemot does not have the recording, or there is none', async () => {
    const g = await newGame();
    const p = phone('0528000004');
    await p.dial();
    await p.record(true); // says nothing
    await p.press(g.pin);
    const row = (await alice.state(g.id)).leaderboard[0]!;
    expect(row.hasRecording).toBe(false);
    expect((await alice.raw('GET', `/api/callers/${row.participantId}/name.wav`)).status).toBe(404);
  });

  it('deletes a caller on request: number, name and recording go, answers stay', async () => {
    const g = await newGame();
    const p = await join('0528000005', g.pin);
    await act(g.id, 'OPEN_NEXT');
    await answer(p, '2');
    const before = (await alice.state(g.id)).leaderboard[0]!;
    expect(before.score).toBeGreaterThan(500);
    const id = before.participantId;

    expect((await alice.raw('DELETE', `/api/callers/${id}`)).status).toBe(204);

    const row = await s.prisma.participant.findUniqueOrThrow({ where: { id } });
    expect(row).toMatchObject({
      phoneHash: null,
      phoneEnc: null,
      displayName: null,
      nameAudioPath: null,
    });
    expect(row.forgottenAt).not.toBeNull();
    expect(deleted).toContain(`ivr2:/klikerim_names/${id.replace(/-/g, '')}.wav`);

    const after = (await alice.state(g.id)).leaderboard.find((r) => r.participantId === id)!;
    expect(after).toMatchObject({ name: 'משתתף שנמחק', score: before.score });
    expect((await alice.request<Caller[]>('GET', '/api/callers')).some((c) => c.id === id)).toBe(
      false,
    );

    // The same number calling again is a new caller, asked for a name again.
    const again = phone('0528000005');
    await again.dial();
    expect(again.heard).toContain(he.sayName);
  });
});

describe('recovery tools', () => {
  it('resumes from a chosen question, without asking callers who already answered it', async () => {
    const g = await newGame();
    const a = await join('0528000010', g.pin);
    const b = await join('0528000011', g.pin);
    await act(g.id, 'OPEN_NEXT');
    await answer(a, '2');
    await act(g.id, 'CLOSE');

    await act(g.id, 'OPEN_AT', { position: 1 });
    const st = await alice.state(g.id);
    expect(st).toMatchObject({ status: 'QUESTION_OPEN', question: { text: 'שאלה אחת' } });

    await b.timeout();
    expect(b.last?.continues).toBe(true); // b never answered: hears the question
    await a.timeout();
    expect(a.last?.read?.name).toMatch(/^w/); // a already answered: keeps waiting
    expect(await status(act(g.id, 'OPEN_AT', { position: 9 }))).toBe(422);
  });

  it('lets callers answer a voided question again when it is replayed, counted once', async () => {
    const g = await newGame();
    const a = await join('0528000012', g.pin);
    await act(g.id, 'OPEN_NEXT');
    await answer(a, '2');
    await act(g.id, 'VOID');
    expect((await alice.state(g.id)).leaderboard[0]!.score).toBe(0);

    await act(g.id, 'OPEN_AT', { position: 1 });
    await answer(a, '1'); // wrong this time
    await act(g.id, 'CLOSE');
    const answers = await s.prisma.answer.findMany({ where: { sessionId: g.id } });
    expect(answers).toHaveLength(1);
    expect(answers[0]).toMatchObject({ option: 1, voided: false, points: 0 });

    const check = await alice.request<{ ok: boolean }>('GET', `/api/games/${g.id}/integrity`);
    expect(check.ok).toBe(true);
  });

  it('finds a damaged score by comparing totals, answers and the audit log, and repairs it', async () => {
    const g = await newGame();
    const a = await join('0528000013', g.pin);
    await act(g.id, 'OPEN_NEXT');
    await answer(a, '2');
    const good = (await alice.state(g.id)).leaderboard[0]!;

    const first = await alice.request<{ ok: boolean; participants: number }>(
      'GET',
      `/api/games/${g.id}/integrity`,
    );
    expect(first).toMatchObject({ ok: true, participants: 1 });

    await s.prisma.sessionParticipant.updateMany({
      where: { sessionId: g.id },
      data: { score: 99_999 },
    });
    const broken = await alice.request<{
      ok: boolean;
      mismatches: {
        saved: { score: number };
        answers: { score: number };
        log: { score: number };
      }[];
    }>('GET', `/api/games/${g.id}/integrity`);
    expect(broken.ok).toBe(false);
    expect(broken.mismatches[0]).toMatchObject({
      saved: { score: 99_999 },
      answers: { score: good.score },
      log: { score: good.score },
    });

    const fixed = await alice.request<{ ok: boolean }>(
      'POST',
      `/api/games/${g.id}/integrity/repair`,
    );
    expect(fixed.ok).toBe(true);
    expect((await alice.state(g.id)).leaderboard[0]!.score).toBe(good.score);
    expect(await status(bob.request('GET', `/api/games/${g.id}/integrity`))).toBe(404);
  });
});
