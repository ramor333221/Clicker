import { FakePhone, HostClient, HostError } from '@klikerim/call-sim';
import type { CreateQuizInput } from '@klikerim/contracts';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { startStack, TOKEN, type Stack } from './stack';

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

/** Alice is the admin (her games need no approval); Bob is a regular host. */
async function makeHost(email: string, role: 'ADMIN' | 'HOST' = 'HOST'): Promise<HostClient> {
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

const phone = (n: string) => new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone: n });

/** A caller joins by PIN and waits (callers are not asked to say their name). */
async function join(n: string, pin: string): Promise<FakePhone> {
  const p = phone(n);
  await p.dial();
  await p.press(pin);
  return p;
}

/** A recorded name from before recordings were switched off, kept on the fake Yemot. */
async function giveRecording(id: string, onYemot = true): Promise<void> {
  const file = id.replace(/-/g, '');
  await s.prisma.participant.update({
    where: { id },
    data: { nameAudioPath: `klikerim_names/${file}.wav` },
  });
  if (onYemot) stored.add(`ivr2:/klikerim_names/${file}.wav`);
}

const idOf = async (host: HostClient, formatted: string) =>
  (await host.request<Caller[]>('GET', '/api/callers')).find((c) => c.phone === formatted)!.id;

/** From the waiting room (or a rejoin): gets the keypad for the open question and presses `key`. */
async function answer(p: FakePhone, key: string): Promise<void> {
  if (p.last?.read?.name.startsWith('w')) await p.timeout();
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
  alice = await makeHost('alice@example.com', 'ADMIN');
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
        hasRecording: false,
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
    await giveRecording(await idOf(alice, '052-800-0003'));
    const row = (await alice.state(g.id)).leaderboard[0]!;
    expect(row.hasRecording).toBe(true);
    const res = await alice.raw('GET', `/api/callers/${row.participantId}/name.wav`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/wav');
    expect(Buffer.from(await res.arrayBuffer())).toEqual(AUDIO);
  });

  it('answers 404 when Yemot does not have the recording, or there is none', async () => {
    const g = await newGame();
    await join('0528000004', g.pin);
    const row = (await alice.state(g.id)).leaderboard[0]!;
    expect(row.hasRecording).toBe(false);
    expect((await alice.raw('GET', `/api/callers/${row.participantId}/name.wav`)).status).toBe(404);
    await giveRecording(row.participantId, false); // listed, but Yemot lost the file
    expect((await alice.raw('GET', `/api/callers/${row.participantId}/name.wav`)).status).toBe(404);
  });

  it('deletes a caller on request: number, name and recording go, answers stay', async () => {
    const g = await newGame();
    const p = await join('0528000005', g.pin);
    await giveRecording(await idOf(alice, '052-800-0005'));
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

    // The same number calling again is a new caller.
    await join('0528000005', g.pin);
    expect(await idOf(alice, '052-800-0005')).not.toBe(id);
  });
});

describe('a list of callers from Excel', () => {
  it('adds names and numbers; listed callers show by name, others by number', async () => {
    const result = await bob.request<{ added: number; updated: number; invalid: unknown[] }>(
      'POST',
      '/api/callers/import',
      {
        rows: [
          { name: 'משה כהן', phone: '052-810-0001' },
          { name: 'רבקה לוי', phone: '528100002' }, // Excel dropped the leading 0
          { name: 'דוד', phone: '+972 52-810-0003' },
          { name: 'שגוי', phone: '1234567' },
        ],
      },
    );
    expect(result).toEqual({ added: 3, updated: 0, invalid: [{ row: 4, phone: '1234567' }] });

    // Bob sees his list before anyone calls; the admin sees it too.
    const mine = await bob.request<Caller[]>('GET', '/api/callers');
    expect(mine.map((c) => [c.displayName, c.phone])).toEqual(
      expect.arrayContaining([
        ['משה כהן', '052-810-0001'],
        ['רבקה לוי', '052-810-0002'],
        ['דוד', '052-810-0003'],
      ]),
    );

    // On the list: shows by name. Not on the list: by number, until the host names them.
    const g = await newGame();
    await join('0528100001', g.pin);
    await join('0528100009', g.pin);
    const names = (await alice.state(g.id)).lobby.map((p) => p.name);
    expect(names).toEqual(['משה כהן', '052-810-0009']);

    // Loading the list again with a new name renames the caller.
    expect(
      await bob.request('POST', '/api/callers/import', {
        rows: [{ name: 'משה כהן הכהן', phone: '0528100001' }],
      }),
    ).toEqual({ added: 0, updated: 1, invalid: [] });
    expect((await alice.state(g.id)).lobby[0]!.name).toBe('משה כהן הכהן');
    expect(await status(bob.request('POST', '/api/callers/import', { rows: [] }))).toBe(400);
  });
});

describe('adding a player by hand', () => {
  it('adds a caller to the list, or into a game where they wait until they call', async () => {
    // To the list only.
    const one = await alice.request<{ id: string; added: boolean }>('POST', '/api/callers', {
      name: 'שלמה לב',
      phone: '052-820-0001',
    });
    expect(one.added).toBe(true);
    const list = await alice.request<{ id: string; displayName: string | null }[]>(
      'GET',
      '/api/callers',
    );
    expect(list.find((c) => c.id === one.id)?.displayName).toBe('שלמה לב');

    // Into a game: listed in the waiting room as not on the line yet.
    const g = await newGame();
    const two = await alice.request<{ id: string; added: boolean }>('POST', '/api/callers', {
      name: 'מרים טל',
      phone: '0528200002',
      gameId: g.id,
    });
    let lobby = (await alice.state(g.id)).lobby;
    expect(lobby).toEqual([expect.objectContaining({ name: 'מרים טל', onCall: false })]);

    // When she calls she is already in: the same player, now on the line, and she plays.
    const p = await join('0528200002', g.pin);
    lobby = (await alice.state(g.id)).lobby;
    expect(lobby).toEqual([
      expect.objectContaining({ participantId: two.id, name: 'מרים טל', onCall: true }),
    ]);
    await act(g.id, 'OPEN_NEXT');
    if (p.last?.read?.name.startsWith('w')) await p.timeout();
    await p.press('2');
    const snap = await alice.state(g.id);
    expect(snap.answered).toBe(1);
    expect(snap.participants).toBe(1);

    // Bad numbers, other hosts' games and ended games are refused.
    expect(
      await status(alice.request('POST', '/api/callers', { name: 'x', phone: '0000000' })),
    ).toBe(400);
    expect(
      await status(
        bob.request('POST', '/api/callers', { name: 'x', phone: '0528200003', gameId: g.id }),
      ),
    ).toBe(404);
    await act(g.id, 'END');
    expect(
      await status(
        alice.request('POST', '/api/callers', { name: 'x', phone: '0528200003', gameId: g.id }),
      ),
    ).toBe(409);
  });
});

describe("each host's own list", () => {
  it('lets every host list any number under their own name; the admin sees it by host', async () => {
    const carol = await makeHost('carol@example.com');
    const fromBob = await bob.request<{ id: string; added: boolean }>('POST', '/api/callers', {
      name: 'אבא',
      phone: '0528300001',
    });
    // Already on Bob's list: Carol adds it too, to her own list, under her own name.
    const fromCarol = await carol.request<{ id: string; added: boolean }>('POST', '/api/callers', {
      name: 'יעקב',
      phone: '052-830-0001',
    });
    expect(fromCarol).toEqual({ id: fromBob.id, added: true });
    const nameIn = async (host: HostClient) =>
      (await host.request<Caller[]>('GET', '/api/callers')).find((c) => c.id === fromBob.id)
        ?.displayName;
    expect(await nameIn(bob)).toBe('אבא');
    expect(await nameIn(carol)).toBe('יעקב');

    // The admin's game shows the admin's own name for the caller, whatever others call them.
    await alice.request('POST', '/api/callers', { name: 'יעקב לוי', phone: '0528300001' });
    await bob.request('PATCH', `/api/callers/${fromBob.id}`, { displayName: 'אבא שלי' });
    const g = await newGame();
    await join('0528300001', g.pin);
    expect((await alice.state(g.id)).lobby[0]!.name).toBe('יעקב לוי');
    expect(await nameIn(bob)).toBe('אבא שלי');

    // The admin's rename changes the name everywhere, also in another user's game.
    const bobsGame = await newGame(bob);
    await bob.request('POST', '/api/callers', {
      name: 'אבא שלי',
      phone: '0528300001',
      gameId: bobsGame.id,
    });
    expect((await bob.state(bobsGame.id)).lobby[0]!.name).toBe('אבא שלי');
    await alice.request('PATCH', `/api/callers/${fromBob.id}`, { displayName: 'יעקב לוי הכהן' });
    expect((await bob.state(bobsGame.id)).lobby[0]!.name).toBe('יעקב לוי הכהן');
    expect(await nameIn(bob)).toBe('יעקב לוי הכהן');
    expect(await nameIn(carol)).toBe('יעקב לוי הכהן');
    // A user's rename stays on their own list.
    await carol.request('PATCH', `/api/callers/${fromBob.id}`, { displayName: 'יענקל' });
    expect(await nameIn(carol)).toBe('יענקל');
    expect(await nameIn(bob)).toBe('יעקב לוי הכהן');

    // The admin sees which hosts each number belongs to; hosts do not get that.
    type Grouped = Caller & { hosts?: { id: string; name: string; callerName: string | null }[] };
    const row = (await alice.request<Grouped[]>('GET', '/api/callers')).find(
      (c) => c.id === fromBob.id,
    )!;
    expect(row.hosts?.map((h) => h.name).sort()).toEqual(
      ['alice@example.com', 'bob@example.com', 'carol@example.com'].sort(),
    );
    expect(row.hosts?.find((h) => h.name === 'carol@example.com')?.callerName).toBe('יענקל');
    const bobs = (await bob.request<Grouped[]>('GET', '/api/callers')).find(
      (c) => c.id === fromBob.id,
    )!;
    expect(bobs.hosts).toBeUndefined();
  });
});

describe('during the game', () => {
  it('fixes the right answer: answers are scored again and the check still agrees', async () => {
    const g = await newGame();
    const a = await join('0528400001', g.pin);
    const b = await join('0528400002', g.pin);
    await act(g.id, 'OPEN_NEXT');
    await answer(a, '2'); // right by the quiz
    await answer(b, '1'); // wrong by the quiz
    let st = await alice.state(g.id);
    const qid = st.question!.id;
    const score = (n: string) => st.leaderboard.find((r) => r.name === n)?.score ?? 0;
    expect(score('052-840-0001')).toBeGreaterThan(500);
    expect(score('052-840-0002')).toBe(0);

    await alice.request('PUT', `/api/games/${g.id}/questions/${qid}/correct`, { option: 1 });
    st = await alice.state(g.id);
    expect(st.question!.correctOption).toBe(1);
    expect(score('052-840-0001')).toBe(0);
    expect(score('052-840-0002')).toBeGreaterThan(500);
    const check = await alice.request<{ ok: boolean }>('GET', `/api/games/${g.id}/integrity`);
    expect(check.ok).toBe(true);

    // Out of range, other hosts, and the waiting room are refused.
    expect(
      await status(
        alice.request('PUT', `/api/games/${g.id}/questions/${qid}/correct`, { option: 4 }),
      ),
    ).toBe(400);
    expect(
      await status(
        bob.request('PUT', `/api/games/${g.id}/questions/${qid}/correct`, { option: 2 }),
      ),
    ).toBe(404);
    const lobby = await newGame();
    expect(
      await status(
        alice.request('PUT', `/api/games/${lobby.id}/questions/${qid}/correct`, { option: 2 }),
      ),
    ).toBe(409);
  });

  it('lists the players on the line, and switches the projector to English', async () => {
    const g = await newGame();
    const a = await join('0528400003', g.pin);
    const b = await join('0528400004', g.pin);
    await join('0528400005', g.pin);
    await act(g.id, 'OPEN_NEXT');
    await answer(a, '2'); // right
    await answer(b, '1'); // wrong
    type WithPlayers = {
      players: { name: string; score: number; answered: boolean; correct: boolean | null }[];
      screenLang: string;
    };
    let st = await alice.request<WithPlayers>('GET', `/api/games/${g.id}`);
    expect(st.players.map((p) => [p.name, p.answered, p.correct])).toEqual([
      ['052-840-0003', true, true],
      ['052-840-0004', true, false],
      ['052-840-0005', false, null],
    ]);
    expect(st.screenLang).toBe('he');
    await alice.request('PUT', `/api/games/${g.id}/language`, { lang: 'en' });
    st = await alice.request<WithPlayers>('GET', `/api/games/${g.id}`);
    expect(st.screenLang).toBe('en');
    expect(await status(alice.request('PUT', `/api/games/${g.id}/language`, { lang: 'fr' }))).toBe(
      400,
    );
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
    expect(b.last?.read?.name).toMatch(/^ans/); // b never answered: gets the keypad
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
