#!/usr/bin/env node
/* eslint-disable no-console */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { playCaller } from './caller';
import { FakePhone } from './fake-phone';
import { HostClient } from './host-client';
import { judge, runLoad } from './load';

const usage = `call-sim: a fake phone for Klikerim

  call-sim call [--pin 123456] [--phone 0501234567]   play one call from the keyboard
  call-sim demo [--callers 20]                         create a quiz and run a whole game
                                                       (logs in with HOST_EMAIL / HOST_PASSWORD)
  call-sim load [--callers 400] [--questions 5] [--answer-sec 15] [--ramp-sec 30]
                [--poll-ms 4000] [--max-p95 500] [--retries 0] [--prefix 0559] [--json]
                                                       a whole game under load; exits 1 if an
                                                       answer is lost, a score is wrong, a call
                                                       fails or p95 latency is over the limit
  call-sim chaos [load options] [--crash-cmd "..."] [--crash-at 2] [--crash-after-sec 4]
                                                       the same game, but the API is killed and
                                                       restarted during question --crash-at;
                                                       phones retry as Yemot does. Exits 1 if a
                                                       confirmed answer is lost or a score is wrong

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
      callers: { type: 'string' },
      questions: { type: 'string', default: '5' },
      'answer-sec': { type: 'string', default: '15' },
      'ramp-sec': { type: 'string', default: '30' },
      'poll-ms': { type: 'string', default: '4000' },
      'max-p95': { type: 'string', default: '500' },
      retries: { type: 'string', default: '0' },
      prefix: { type: 'string', default: '0559' },
      json: { type: 'boolean', default: false },
      'crash-cmd': {
        type: 'string',
        default: 'docker compose kill api && docker compose up -d api',
      },
      'crash-at': { type: 'string', default: '2' },
      'crash-after-sec': { type: 'string', default: '4' },
    },
  });
  const [command] = positionals;
  const url = values.url ?? 'http://localhost:3001';
  const token = values.token ?? '';
  if (command && !token) throw new Error('Set --token or YEMOT_TOKEN');

  if (command === 'call') return interactiveCall(url, token, values.pin, values.phone);
  if (command === 'demo' || command === 'load' || command === 'chaos') {
    const email = process.env.HOST_EMAIL;
    const password = process.env.HOST_PASSWORD;
    if (!email || !password) throw new Error('Set HOST_EMAIL and HOST_PASSWORD');
    if (command === 'demo') return demo(url, token, Number(values.callers ?? 20), email, password);
    const report = await runLoad({
      url,
      token,
      email,
      password,
      callers: Number(values.callers ?? 400),
      questions: Number(values.questions),
      answerSec: Number(values['answer-sec']),
      rampSec: Number(values['ramp-sec']),
      pollMs: Number(values['poll-ms']),
      // While the API is down every request fails; keep trying for a minute, as Yemot does.
      retries: command === 'chaos' ? 60 : Number(values.retries),
      phonePrefix: values.prefix,
      log: values.json ? undefined : (l) => console.log(l),
      onQuestionOpen:
        command === 'chaos'
          ? async (n) => {
              if (n !== Number(values['crash-at'])) return;
              await sleep(Number(values['crash-after-sec']) * 1_000);
              console.log(`  crashing the API: ${values['crash-cmd']}`);
              await run(values['crash-cmd']!);
            }
          : undefined,
    });
    // After a crash, latency includes the downtime: only correctness counts.
    const problems = judge(report, command === 'chaos' ? Infinity : Number(values['max-p95']));
    if (values.json) console.log(JSON.stringify({ ...report, problems }, null, 2));
    else printReport(report, problems);
    if (problems.length) process.exitCode = 1;
    return;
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

function run(cmd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, { shell: true, stdio: 'inherit' });
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)),
    );
    child.on('error', reject);
  });
}

function printReport(r: Awaited<ReturnType<typeof runLoad>>, problems: string[]): void {
  console.log(`
Calls        ${r.finishedCalls}/${r.callers} finished, ${r.failedCalls} failed
Requests     ${r.requests} (${r.failedRequests} failed, ${r.retriedRequests} needed a retry)
Latency ms   p50 ${r.latencyMs.p50}   p95 ${r.latencyMs.p95}   p99 ${r.latencyMs.p99}   max ${r.latencyMs.max}
Answers      confirmed ${r.confirmed.join(' / ')}
             saved     ${r.saved.join(' / ')}
Score check  ${r.integrityOk ? 'OK' : 'MISMATCH'}
Duration     ${r.durationSec}s
${problems.length ? `FAILED:\n  ${problems.join('\n  ')}` : 'PASSED'}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
