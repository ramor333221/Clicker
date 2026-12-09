#!/usr/bin/env node
/* eslint-disable no-console */
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { playCaller } from './caller';
import { FakePhone } from './fake-phone';
import { HostClient } from './host-client';

const usage = `call-sim: a fake phone for Klikerim

  call-sim call [--pin 123456] [--phone 0501234567]   play one call from the keyboard
  call-sim demo [--callers 20]                         create a quiz and run a whole game
                                                       (logs in with HOST_EMAIL / HOST_PASSWORD)

Options:
  --url     API address (default $API_URL or http://localhost:3001)
  --token   Yemot webhook token (default $YEMOT_TOKEN)`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      url: { type: 'string', default: process.env.API_URL ?? 'http://localhost:3001' },
      token: { type: 'string', default: process.env.YEMOT_TOKEN ?? '' },
      pin: { type: 'string' },
      phone: { type: 'string' },
      callers: { type: 'string', default: '20' },
    },
  });
  const [command] = positionals;
  const url = values.url ?? 'http://localhost:3001';
  const token = values.token ?? '';
  if (command && !token) throw new Error('Set --token or YEMOT_TOKEN');

  if (command === 'call') return interactiveCall(url, token, values.pin, values.phone);
  if (command === 'demo') {
    const email = process.env.HOST_EMAIL;
    const password = process.env.HOST_PASSWORD;
    if (!email || !password) throw new Error('Set HOST_EMAIL and HOST_PASSWORD for the demo');
    return demo(url, token, Number(values.callers), email, password);
  }
  console.log(usage);
}

async function interactiveCall(
  url: string,
  token: string,
  pin: string | undefined,
  phone: string | undefined,
): Promise<void> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const p = new FakePhone({ baseUrl: url, token, phone: phone ?? '0501234567' });
  let r = await p.dial();
  for (;;) {
    console.log(`🔊 ${r.speech.join(' ') || '(silence)'}`);
    if (r.hangup) break;
    if (r.continues) {
      r = await p.continue();
      continue;
    }
    if (r.read?.record) {
      const say = (await rl.question(`🎙  say your name? (Enter = yes, n = stay silent): `)).trim();
      r = await p.record(say.toLowerCase() === 'n');
      continue;
    }
    if (r.read?.name.startsWith('pin') && pin) {
      console.log(`⌨  ${pin}`);
      r = await p.press(pin);
      pin = undefined;
      continue;
    }
    const keys = (await rl.question(`⌨  keys (Enter = no key): `)).trim();
    r = keys ? await p.press(keys) : await p.timeout();
  }
  rl.close();
}

async function demo(
  url: string,
  token: string,
  callers: number,
  email: string,
  password: string,
): Promise<void> {
  const host = new HostClient(url);
  await host.login(email, password);
  const quiz = await host.createQuiz({
    title: 'חידון הדגמה',
    mode: 'QUIZ',
    questions: [
      {
        text: 'כמה ימים בשבוע',
        options: ['חמישה', 'שישה', 'שבעה'],
        correctOption: 3,
        timeLimitSec: 10,
      },
      {
        text: 'כמה חודשים בשנה רגילה',
        options: ['עשרה', 'שנים עשר', 'שלושה עשר'],
        correctOption: 2,
        timeLimitSec: 10,
      },
    ],
  });
  const game = await host.startGame(quiz.id);
  console.log(`Game started. PIN ${game.pin}. ${callers} callers dialling…`);

  const playing = Array.from({ length: callers }, (_, i) => {
    const phone = new FakePhone({
      baseUrl: url,
      token,
      phone: `05${String(10_000_000 + i).padStart(8, '0')}`,
    });
    return playCaller(phone, game.pin, () => String(1 + Math.floor(Math.random() * 3)), {
      delayMs: Math.random() * 3_000,
      pollMs: 500,
    });
  });

  let version = game.version;
  await sleep(2_000);
  for (let q = 1; q <= 2; q++) {
    version = (await host.act(game.id, { action: 'OPEN_NEXT', version })).version;
    console.log(`Question ${q} open`);
    await sleep(8_000);
    version = (await host.act(game.id, { action: 'CLOSE', version })).version;
    const s = await host.state(game.id);
    console.log(`  answers per key: ${JSON.stringify(s.answerCounts)}`);
  }
  await host.act(game.id, { action: 'END', version });
  await Promise.all(playing);

  const s = await host.state(game.id);
  console.log('Top 5:');
  for (const row of s.leaderboard.slice(0, 5)) console.log(`  ${row.rank}. ${row.score}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
