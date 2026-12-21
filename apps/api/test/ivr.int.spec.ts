import { FakePhone, HostClient, HostError, playCaller } from '@klikerim/call-sim';
import { prompts as he, scoreAnswer } from '@klikerim/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { playback, RETRY_WINDOW_MS, startStack, TOKEN, type Stack } from './stack';

let s: Stack;
let host: HostClient;

beforeAll(async () => {
  s = await startStack();
  await s.prisma.host.create({
    data: {
      email: 'ivr@example.com',
      role: 'ADMIN',
      passwordHash: await hashPassword('ivr-test-password'),
    },
  });
  host = new HostClient(s.baseUrl);
  await host.login('ivr@example.com', 'ivr-test-password');
});
afterAll(() => s?.stop());

const phone = (n: string | null, callId?: string) =>
  new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone: n, ...(callId ? { callId } : {}) });

async function newGame(mode: 'QUIZ' | 'POLL' = 'QUIZ') {
  const quiz = await host.createQuiz({
    title: 'מבחן',
    mode,
    questions: [
      {
        text: 'שאלה אחת',
        options: ['א', 'ב', 'ג'],
        correctOption: mode === 'QUIZ' ? 2 : null,
        timeLimitSec: 20,
      },
      {
        text: 'שאלה שתיים',
        options: ['ד', 'ה'],
        correctOption: mode === 'QUIZ' ? 1 : null,
        timeLimitSec: 20,
      },
    ],
  });
  const game = await host.startGame(quiz.id);
  let version = game.version;
  return {
    ...game,
    async act(action: 'OPEN_NEXT' | 'CLOSE' | 'REVEAL' | 'VOID' | 'PAUSE' | 'RESUME' | 'END') {
      version = (await host.act(game.id, { action, version })).version;
    },
  };
}

/** Dials, enters the PIN and returns the phone once it is in the game. */
async function join(p: FakePhone, pin: string) {
  await p.dialIn();
  await p.press(pin);
  return p;
}

/** From the waiting room: hears the open question, then is asked for a key. */
/** The question is on the screen only: the phone plays a tone and goes to the keypad. */
async function hearQuestion(p: FakePhone) {
  if (p.last?.read?.name.startsWith('w')) await p.timeout();
  expect(p.last?.read?.name).toMatch(/^ans\d+$/);
  expect(p.heard).toContain(he.pressNow);
}

describe('security', () => {
  it('rejects a wrong token with 403', async () => {
    const res = await fetch(`${s.baseUrl}/ivr/yemot?token=wrong&ApiCallId=x&ApiPhone=0501234567`);
    expect(res.status).toBe(403);
  });

  it('rejects a request without a call ID with 400', async () => {
    const res = await fetch(`${s.baseUrl}/ivr/yemot?token=${TOKEN}`);
    expect(res.status).toBe(400);
  });

  it('never stores a phone number in clear', async () => {
    const p = await join(phone('0521112233'), '000000');
    expect(p.heard).toContain(he.pinNotFound);
    const rows = await s.prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM participants WHERE phone_hash LIKE '%0521112233%' OR phone_enc LIKE '%0521112233%'`;
    expect(Number(rows[0]!.n)).toBe(0);
  });
});

describe('a whole quiz over the phone', () => {
  it('joins, answers, scores by speed, and announces the final rank', async () => {
    const g = await newGame();
    const fast = await join(phone('0501000001'), g.pin);
    const wrong = await join(phone('0501000002'), g.pin);
    const silent = await join(phone('0501000003'), g.pin);
    expect(fast.heard).toContain(he.joined);

    await g.act('OPEN_NEXT');
    for (const p of [fast, wrong, silent]) await hearQuestion(p);
    // The question and its answers are not read aloud.
    expect(fast.transcript.join(' ')).not.toContain('שאלה אחת');

    await fast.press('2');
    expect(fast.heard).toContain(he.answerReceived);
    await wrong.press('1');
    expect(wrong.heard).toContain(he.answerReceived);
    await silent.timeout();
    expect(silent.heard).toContain(he.timeUp);

    const mid = await host.state(g.id);
    expect(mid.answerCounts).toEqual({ '1': 1, '2': 1 });
    expect(mid.connectedCalls).toBe(3);

    await g.act('CLOSE');
    await g.act('OPEN_NEXT');
    for (const p of [fast, wrong]) await hearQuestion(p);
    await fast.press('1');
    await wrong.press('1');
    await g.act('END');

    // Everyone in the waiting room hears the end on their next re-check.
    for (const p of [fast, wrong, silent]) {
      await p.timeout();
      expect(p.last?.hangup).toBe(true);
    }
    expect(fast.heard).toContain(he.gameOver);
    expect(fast.heard).toMatch(new RegExp(`${he.finishedPlace} 1`));
    expect(silent.heard).toMatch(
      new RegExp(`${he.youScored} 0 ${he.points} ${he.finishedPlace} 3`),
    );

    // Integrity: every saved score equals the sum of its answers' points.
    const mismatches = await s.prisma.$queryRaw<unknown[]>`
      SELECT sp.participant_id FROM session_participants sp
      LEFT JOIN answers a ON a.session_id = sp.session_id AND a.participant_id = sp.participant_id
      WHERE sp.session_id = ${g.id}::uuid
      GROUP BY sp.participant_id, sp.score
      HAVING sp.score <> COALESCE(SUM(a.points), 0)`;
    expect(mismatches).toEqual([]);

    const answers = await s.prisma.answer.findMany({
      where: { sessionId: g.id, points: { gt: 0 } },
    });
    for (const a of answers) {
      expect(a.points).toBe(scoreAnswer({ correct: true, answerMs: a.answerMs, limitMs: 20_000 }));
    }
  });

  it('records poll votes without points', async () => {
    const g = await newGame('POLL');
    const p = await join(phone('0501000010'), g.pin);
    await g.act('OPEN_NEXT');
    await hearQuestion(p);
    await p.press('3');
    expect(p.heard).toContain(he.voteReceived);
    const a = await s.prisma.answer.findFirstOrThrow({ where: { sessionId: g.id } });
    expect(a).toMatchObject({ option: 3, points: 0 });
  });

  it('a survey question inside a quiz counts the vote and leaves the score alone', async () => {
    const quiz = await host.createQuiz({
      title: 'מעורב',
      mode: 'QUIZ',
      questions: [
        { text: 'מה דעתכם?', options: ['א', 'ב', 'ג'], correctOption: null, timeLimitSec: 20 },
        { text: 'שאלת ידע', options: ['ד', 'ה'], correctOption: 1, timeLimitSec: 20 },
      ],
    });
    const game = await host.startGame(quiz.id);
    let version = game.version;
    const act = async (action: 'OPEN_NEXT' | 'CLOSE' | 'END') => {
      version = (await host.act(game.id, { action, version })).version;
    };
    const p = await join(phone('0501000011'), game.pin);
    await act('OPEN_NEXT');
    await hearQuestion(p);
    await p.press('3');
    expect(p.heard).toContain(he.voteReceived);
    const vote = await s.prisma.answer.findFirstOrThrow({ where: { sessionId: game.id } });
    expect(vote).toMatchObject({ option: 3, points: 0 });

    await act('CLOSE');
    await act('OPEN_NEXT');
    await hearQuestion(p);
    await p.press('1');
    expect(p.heard).toContain(he.answerReceived);
    const snap = await host.request<{ leaderboard: { score: number }[] }>(
      'GET',
      `/api/games/${game.id}`,
    );
    expect(snap.leaderboard[0]!.score).toBeGreaterThan(0);
    const scored = await s.prisma.answer.findMany({ where: { sessionId: game.id } });
    expect(scored.reduce((t, x) => t + x.points, 0)).toBe(snap.leaderboard[0]!.score);
  });

  it('a practice first question tells right or wrong and scores nothing', async () => {
    const quiz = await host.createQuiz({
      title: 'עם ניסיון',
      mode: 'QUIZ',
      questions: [
        { text: 'ניסיון', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20, practice: true },
        { text: 'אמיתית', options: ['ג', 'ד'], correctOption: 2, timeLimitSec: 20 },
      ],
    });
    const game = await host.startGame(quiz.id);
    let version = game.version;
    const act = async (action: 'OPEN_NEXT' | 'CLOSE') => {
      version = (await host.act(game.id, { action, version })).version;
    };
    const p = await join(phone('0501000012'), game.pin);
    await act('OPEN_NEXT');
    await hearQuestion(p);
    expect(p.transcript.join(' ')).toContain(he.practiceQuestion);
    await p.press('1');
    expect(p.heard).toContain(he.answerReceived);
    expect(await s.prisma.answer.findFirstOrThrow({ where: { sessionId: game.id } })).toMatchObject(
      { option: 1, points: 0 },
    );
    await act('CLOSE');
    const snap = await host.request<{ leaderboard: { score: number }[] }>(
      'GET',
      `/api/games/${game.id}`,
    );
    expect(snap.leaderboard[0]?.score ?? 0).toBe(0);
  });

  it('runs a game with 30 scripted callers to the end', async () => {
    const g = await newGame();
    const callers = Array.from({ length: 30 }, (_, i) =>
      playCaller(phone(`0502${String(i).padStart(6, '0')}`), g.pin, () => '2', {
        pollMs: 50,
        playbackMs: RETRY_WINDOW_MS + 50,
      }),
    );
    await new Promise((r) => setTimeout(r, 1_500));
    await g.act('OPEN_NEXT');
    await new Promise((r) => setTimeout(r, 2_000));
    await g.act('END');
    const done = await Promise.all(callers);
    expect(done.every((p) => p.last?.hangup)).toBe(true);
    expect(await s.prisma.answer.count({ where: { sessionId: g.id } })).toBe(30);
  }, 60_000);
});

describe('failures and retries', () => {
  it('returns the same reply to an exact retry and counts the answer once', async () => {
    const g = await newGame();
    const p = await join(phone('0501000020'), g.pin);
    await g.act('OPEN_NEXT');
    await hearQuestion(p);
    await p.press('2');
    const original = p.lastRaw;

    expect(await p.retry()).toBe(original);
    expect(await s.prisma.answer.count({ where: { sessionId: g.id } })).toBe(1);
    const sp = await s.prisma.sessionParticipant.findFirstOrThrow({ where: { sessionId: g.id } });
    const a = await s.prisma.answer.findFirstOrThrow({ where: { sessionId: g.id } });
    expect(sp.score).toBe(a.points);
  });

  it('counts an answer once when the same request arrives 5 times at once', async () => {
    const g = await newGame();
    const p = await join(phone('0501000021'), g.pin);
    await g.act('OPEN_NEXT');
    await hearQuestion(p);
    const name = p.last!.read!.name;
    const url = new URL(`${s.baseUrl}/ivr/yemot`);
    url.search = new URLSearchParams({
      token: TOKEN,
      ApiCallId: p.callId,
      ApiPhone: '0501000021',
      [name]: '2',
    }).toString();
    // Other collected values are not needed: the server reads only the pending one.
    const replies = await Promise.all(
      Array.from({ length: 5 }, () => fetch(url).then((r) => r.text())),
    );
    expect(new Set(replies).size).toBe(1);
    expect(await s.prisma.answer.count({ where: { sessionId: g.id } })).toBe(1);
  });

  it('counts a key pressed in the waiting room as soon as the question is on the screen', async () => {
    const g = await newGame();
    const p = await join(phone('0501000022'), g.pin);
    expect(p.last?.read?.name).toMatch(/^w/);
    await g.act('OPEN_NEXT');
    // The phone has not caught up yet (still "waiting"), but the caller sees the screen.
    await p.press('2');
    expect(p.heard).toContain(he.answerReceived);
    const a = await s.prisma.answer.findFirstOrThrow({ where: { sessionId: g.id } });
    expect(a.option).toBe(2);
    expect(a.points).toBeGreaterThan(900);
  });

  it('puts a caller who redials straight back into the game with the same score', async () => {
    const g = await newGame();
    const first = await join(phone('0501000030'), g.pin);
    await g.act('OPEN_NEXT');
    await hearQuestion(first);
    await first.press('2');
    const before = await s.prisma.sessionParticipant.findFirstOrThrow({
      where: { sessionId: g.id },
    });
    await first.hangup();

    await g.act('CLOSE');
    await g.act('OPEN_NEXT');
    const again = phone('0501000030');
    await again.dialIn();
    expect(again.heard).toContain(he.welcomeBack);
    expect(again.heard).toContain(he.pressNow);
    const after = await s.prisma.sessionParticipant.findFirstOrThrow({
      where: { sessionId: g.id },
    });
    expect(after.score).toBe(before.score);
    expect(await s.prisma.sessionParticipant.count({ where: { sessionId: g.id } })).toBe(1);
  });

  it('runs every caller on the clock from the screen, also after redialling', async () => {
    const g = await newGame();
    const first = await join(phone('0501000031'), g.pin);
    await g.act('OPEN_NEXT');
    await hearQuestion(first);
    const opened = (await s.prisma.gameSession.findUniqueOrThrow({ where: { id: g.id } }))
      .questionOpenedAt!;
    const heardAt = (
      await s.prisma.callState.findUniqueOrThrow({ where: { apiCallId: first.callId } })
    ).questionHeardAt!;
    expect(heardAt).toEqual(opened);
    await first.hangup();

    await playback();
    const again = phone('0501000031');
    await again.dialIn();
    const second = await s.prisma.callState.findUniqueOrThrow({
      where: { apiCallId: again.callId },
    });
    expect(second.questionHeardAt).toEqual(opened);
  });

  it('lets a hidden number play as a guest', async () => {
    const g = await newGame();
    const p = await join(phone(null), g.pin);
    expect(p.heard).toContain(he.joined);
    const sp = await s.prisma.sessionParticipant.findFirstOrThrow({
      where: { sessionId: g.id },
      include: { participant: true },
    });
    expect(sp.participant).toMatchObject({ isGuest: true, phoneHash: null });
  });

  it('hangs up after three wrong PINs', async () => {
    const p = phone('0501000040');
    await p.dialIn();
    await p.press('111111');
    await p.press('222222');
    await p.press('333333');
    expect(p.last?.hangup).toBe(true);
    expect(p.heard).toContain(he.tooManyAttempts);
  });

  it('lets only one of two dashboard tabs advance the game', async () => {
    const g = await newGame();
    const results = await Promise.allSettled([
      host.act(g.id, { action: 'OPEN_NEXT', version: g.version }),
      host.act(g.id, { action: 'OPEN_NEXT', version: g.version }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect((failed.reason as HostError).status).toBe(409);
  });

  it('a break stops the clock and the answers, and gives the time back afterwards', async () => {
    const g = await newGame();
    const p = await join(phone('0501000050'), g.pin);
    await g.act('OPEN_NEXT');
    await hearQuestion(p);
    const closeAt = async () =>
      (await s.prisma.gameSession.findUniqueOrThrow({ where: { id: g.id } })).questionCloseAt!;
    const heardAt = async () =>
      (await s.prisma.callState.findUniqueOrThrow({ where: { apiCallId: p.callId } }))
        .questionHeardAt!;
    const [close, heard] = [await closeAt(), await heardAt()];

    // A key pressed during the break is no answer: the caller hears that it is a break.
    await g.act('PAUSE');
    await p.press('2');
    expect(await s.prisma.answer.count({ where: { sessionId: g.id } })).toBe(0);
    const other = await join(phone('0501000051'), g.pin);
    expect(other.heard).toContain(he.paused);
    await new Promise((r) => setTimeout(r, 1_000));
    await g.act('RESUME');

    expect((await closeAt()).getTime() - close.getTime()).toBeGreaterThanOrEqual(1_000);
    expect((await heardAt()).getTime() - heard.getTime()).toBeGreaterThanOrEqual(1_000);
    // The same caller can answer now.
    await hearQuestion(p);
    await p.press('2');
    expect(await s.prisma.answer.count({ where: { sessionId: g.id } })).toBe(1);
  });

  it('writes an audit event for every state change', async () => {
    const g = await newGame();
    const p = await join(phone('0501000060'), g.pin);
    await g.act('OPEN_NEXT');
    await hearQuestion(p);
    await p.press('2');
    await g.act('END');
    const types = (
      await s.prisma.domainEvent.findMany({ where: { sessionId: g.id }, orderBy: { id: 'asc' } })
    ).map((e) => e.type);
    expect(types).toEqual([
      'GAME_STARTED',
      'PARTICIPANT_JOINED',
      'QUESTION_OPENED',
      'ANSWER_SAVED',
      'GAME_ENDED',
    ]);
  });
});

describe('caller registration', () => {
  it("never asks callers to say their name: names come from the host's list", async () => {
    const g = await newGame();
    const p = phone('0507000001');
    await p.dial();
    await p.press(g.pin, { sayName: false });
    expect(p.heard).toContain(he.joined);
    expect(p.heard).not.toContain(he.sayName);
    expect(p.last?.read?.record ?? null).toBeNull();
    expect(p.last?.read?.name).toMatch(/^w/);
  });

  it('never asks a hidden number for a name', async () => {
    const p = phone(null);
    await p.dial();
    expect(p.heard).not.toContain(he.sayName);
    expect(p.last?.read?.name).toMatch(/^pin/);
  });
});

describe('database outage', () => {
  it('tells the caller about a technical problem instead of going silent', async () => {
    await s.pg.stop();
    const p = phone('0501000099');
    await p.dialIn();
    expect(p.heard).toContain(he.technicalProblem);
    expect(p.last?.hangup).toBe(true);
  });
});
