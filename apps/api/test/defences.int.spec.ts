import { FakePhone, HostClient, HostError } from '@klikerim/call-sim';
import { prompts as he } from '@klikerim/domain';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password';
import { startStack, TOKEN, type Stack } from './stack';

/** The defences of the phone line and the dashboard, with small limits so each is quick to hit. */
let s: Stack;
let host: HostClient;
let pin: string;

const phone = (n: string | null) => new FakePhone({ baseUrl: s.baseUrl, token: TOKEN, phone: n });

async function status(p: Promise<unknown>): Promise<number> {
  try {
    await p;
    return 200;
  } catch (e) {
    return (e as HostError).status;
  }
}

/** Dials, skips the name, enters a PIN. */
async function tryPin(p: FakePhone, code: string) {
  await p.dialIn();
  if (!p.last?.hangup) await p.press(code);
  return p;
}

beforeAll(async () => {
  s = await startStack({
    CALLS_PER_NUMBER_10MIN: '4',
    PIN_FAILS_PER_NUMBER_HOUR: '3',
    PIN_FAILS_SYSTEM_MINUTE: '8',
    IVR_REQUESTS_PER_CALL_10S: '6',
  });
  await s.prisma.host.create({
    data: {
      email: 'h@example.com',
      role: 'ADMIN',
      passwordHash: await hashPassword('host-password-1'),
    },
  });
  host = new HostClient(s.baseUrl);
  await host.login('h@example.com', 'host-password-1');
  const q = await host.createQuiz({
    title: 'חידון',
    mode: 'QUIZ',
    questions: [{ text: 'שאלה', options: ['א', 'ב'], correctOption: 1, timeLimitSec: 20 }],
  });
  pin = (await host.startGame(q.id)).pin;
});
afterAll(() => s?.stop());
beforeEach(async () => {
  await s.prisma.pinFailure.deleteMany();
});

describe('dashboard', () => {
  it('sends security headers', async () => {
    const res = await fetch(`${s.baseUrl}/health`);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
  });
});

describe('blocklist', () => {
  it('refuses a blocked number at once, and lets it in again once unblocked', async () => {
    await tryPin(phone('0529000001'), pin);
    const id = (await host.request<{ id: string; phone: string }[]>('GET', '/api/callers')).find(
      (c) => c.phone === '052-900-0001',
    )!.id;

    await host.request('POST', `/api/callers/${id}/block`, { note: 'הטרדה' });
    expect(
      (await host.request<{ id: string; blocked: boolean }[]>('GET', '/api/callers')).find(
        (c) => c.id === id,
      )?.blocked,
    ).toBe(true);
    const blocked = phone('0529000001');
    await blocked.dial();
    expect(blocked.heard).toBe(he.goodbye);
    expect(blocked.last?.hangup).toBe(true);

    await host.request('DELETE', `/api/callers/${id}/block`);
    const back = phone('0529000001');
    await back.dial();
    expect(back.last?.hangup).toBe(false);
  });
});

describe('call and PIN limits', () => {
  it('refuses a number that calls too often in 10 minutes', async () => {
    for (let i = 0; i < 4; i++) {
      const p = phone('0529000002');
      await p.dialIn();
      expect(p.last?.hangup).toBe(false);
    }
    const fifth = phone('0529000002');
    await fifth.dial();
    expect(fifth.heard).toContain(he.tooManyCalls);
    expect(fifth.last?.hangup).toBe(true);
  });

  it('stops a number that guessed too many wrong PINs from entering more', async () => {
    const p = phone('0529000003');
    await p.dialIn();
    await p.press('111111');
    await p.press('222222');
    await p.press('333333');
    expect(p.last?.hangup).toBe(true);

    const again = phone('0529000003');
    await again.dial();
    expect(again.heard).toBe(he.tooManyAttempts);
    expect(again.last?.hangup).toBe(true);
  });

  it('allows one wrong PIN per call while guessing is high system-wide, but not the right one', async () => {
    // Eight wrong PINs from four numbers: the system-wide limit.
    for (const n of ['0529000010', '0529000011', '0529000012', '0529000013']) {
      const p = phone(n);
      await p.dialIn();
      await p.press('444444');
      await p.press('555555');
    }
    const wrong = await tryPin(phone('0529000014'), '666666');
    expect(wrong.heard).toContain(he.tooManyAttempts);
    expect(wrong.last?.hangup).toBe(true);

    const right = await tryPin(phone('0529000015'), pin);
    expect(right.heard).toContain(he.joined);
  });
});

describe('a call flooding the line', () => {
  it('hangs up a call that sends far more requests than a phone can', async () => {
    const p = phone('0529000020');
    await p.dialIn();
    let last = '';
    for (let i = 0; i < 6; i++) last = await p.retry();
    expect(last).toContain('go_to_folder=hangup');
    expect(last).toContain(he.goodbye);
  });
});

describe('safe mode', () => {
  it('closes the line and makes the dashboard read-only until switched off', async () => {
    await host.request('PUT', '/api/system/safe-mode', { on: true });
    expect(await host.request('GET', '/api/system/safe-mode')).toEqual({ on: true });

    const p = phone('0529000030');
    await p.dial();
    expect(p.heard).toBe(he.lineClosed);
    expect(p.last?.hangup).toBe(true);

    const quiz = {
      title: 'x',
      mode: 'POLL',
      questions: [{ text: 'q', options: ['a', 'b'], correctOption: null, timeLimitSec: 20 }],
    };
    expect(await status(host.request('POST', '/api/quizzes', quiz))).toBe(503);
    expect(await status(host.request('GET', '/api/quizzes'))).toBe(200);

    await host.request('PUT', '/api/system/safe-mode', { on: false });
    expect(await status(host.request('POST', '/api/quizzes', quiz))).toBe(200);
    const after = phone('0529000031');
    await after.dial();
    expect(after.last?.hangup).toBe(false);
    expect(
      await s.prisma.domainEvent.count({
        where: { type: { in: ['SAFE_MODE_ON', 'SAFE_MODE_OFF'] } },
      }),
    ).toBe(2);
  });
});

describe('rotating the phone keys', () => {
  // Last on purpose: the running app keeps the old keys.
  it('re-hashes and re-encrypts callers and blocked numbers, and refuses a wrong current key', async () => {
    const { PhoneCrypto } = await import('../src/participants/phone-crypto');
    const { rotatePhoneKeys } = await import('../src/participants/rotate-phone-keys');
    const key = () => randomBytes(32).toString('base64');
    const current = new PhoneCrypto(process.env.PHONE_HASH_KEY!, process.env.PHONE_ENC_KEY!);
    const next = new PhoneCrypto(key(), key());

    const callers = await host.request<{ id: string; phone: string }[]>('GET', '/api/callers');
    const target = callers.find((c) => c.phone === '052-900-0001')!;
    await host.request('POST', `/api/callers/${target.id}/block`, {});

    await expect(rotatePhoneKeys(s.prisma, new PhoneCrypto(key(), key()), next)).rejects.toThrow();
    expect(
      await s.prisma.participant.count({ where: { phoneHash: current.hash('0529000001') } }),
    ).toBe(1);

    const counts = await rotatePhoneKeys(s.prisma, current, next);
    expect(counts.participants).toBe(
      await s.prisma.participant.count({ where: { phoneEnc: { not: null } } }),
    );
    expect(counts.blocked).toBe(1);

    const p = await s.prisma.participant.findUniqueOrThrow({
      where: { phoneHash: next.hash('0529000001') },
    });
    expect(p.id).toBe(target.id);
    expect(next.decrypt(p.phoneEnc!)).toBe('0529000001');
    const b = await s.prisma.blockedNumber.findUniqueOrThrow({
      where: { phoneHash: next.hash('0529000001') },
    });
    expect(next.decrypt(b.phoneEnc)).toBe('0529000001');
    expect(
      await s.prisma.participant.count({ where: { phoneHash: current.hash('0529000001') } }),
    ).toBe(0);
  });
});
