import { prompts as he } from '@klikerim/domain';
import type { ParsedResponse } from '@klikerim/yemot';
import { playCaller } from './caller';
import { FakePhone } from './fake-phone';
import { HostClient } from './host-client';

export interface LoadOptions {
  url: string;
  token: string;
  email: string;
  password: string;
  callers: number;
  questions: number;
  /** Seconds callers have to answer; each answers at a random moment within it. */
  answerSec: number;
  /** Callers dial in spread over this many seconds. */
  rampSec: number;
  /** How often a waiting caller asks again. Yemot waits 4 s; less makes a harsher test. */
  pollMs: number;
  /** Network retries per request, for tests that restart the server. */
  retries?: number;
  /** First digits of the simulated numbers; change it between runs within 10 minutes. */
  phonePrefix?: string;
  /** Called between the host's steps, e.g. to restart the server mid-question. */
  onQuestionOpen?: (n: number) => Promise<void>;
  log?: (line: string) => void;
}

export interface LoadReport {
  callers: number;
  finishedCalls: number;
  failedCalls: number;
  failures: string[];
  requests: number;
  failedRequests: number;
  retriedRequests: number;
  latencyMs: { p50: number; p95: number; p99: number; max: number };
  /** Per question: answers callers were told were saved, and answers the database holds. */
  confirmed: number[];
  saved: number[];
  integrityOk: boolean;
  durationSec: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A whole game under load: a host creates a quiz and runs it while `callers` simulated phones
 * dial in and answer. Every answer a caller was told was saved must be in the results, and the
 * score check must pass.
 */
export async function runLoad(o: LoadOptions): Promise<LoadReport> {
  const log = o.log ?? (() => undefined);
  const started = Date.now();
  const host = new HostClient(o.url);
  await host.login(o.email, o.password);
  const quiz = await host.createQuiz({
    title: `בדיקת עומס ${new Date().toISOString().slice(0, 16)}`,
    mode: 'QUIZ',
    questions: Array.from({ length: o.questions }, (_, i) => ({
      text: `שאלה מספר ${i + 1}`,
      options: ['אחת', 'שתיים', 'שלוש', 'ארבע'],
      correctOption: 1 + (i % 4),
      timeLimitSec: o.answerSec + 5,
    })),
  });
  const game = await host.startGame(quiz.id);
  log(`Game ${game.id}, PIN ${game.pin}: ${o.callers} callers dialling over ${o.rampSec}s`);

  const latencies: number[] = [];
  let failedRequests = 0;
  let retriedRequests = 0;
  const onRequest = (r: { ms: number; ok: boolean; retried: number }) => {
    if (r.ok) latencies.push(r.ms);
    else failedRequests++;
    if (r.retried > 0) retriedRequests++;
  };

  let current = -1; // index of the open question
  const confirmed = Array<number>(o.questions).fill(0);
  const onAnswered = (reply: ParsedResponse) => {
    const said = reply.speech.join(' ');
    if (said.includes(he.answerReceived) || said.includes(he.voteReceived)) confirmed[current]!++;
  };

  const prefix = o.phonePrefix ?? '0559';
  const calls = Array.from({ length: o.callers }, async (_, i) => {
    await sleep(Math.random() * o.rampSec * 1_000);
    const phone = new FakePhone({
      baseUrl: o.url,
      token: o.token,
      phone: `${prefix}${String(i).padStart(10 - prefix.length, '0')}`,
      retries: o.retries ?? 0,
      onRequest,
    });
    return playCaller(phone, game.pin, () => String(1 + Math.floor(Math.random() * 4)), {
      delayMs: () => Math.random() * o.answerSec * 800,
      pollMs: o.pollMs,
      maxSteps: 100_000,
      onAnswered,
    });
  });
  const ended = Promise.allSettled(calls);

  let version = game.version;
  await sleep(o.rampSec * 1_000 + o.pollMs + 1_000);
  for (let q = 0; q < o.questions; q++) {
    version = (await host.act(game.id, { action: 'OPEN_NEXT', version })).version;
    current = q;
    log(`Question ${q + 1} open`);
    await o.onQuestionOpen?.(q + 1);
    await sleep(o.pollMs + o.answerSec * 1_000 + 2_000);
    version = (await retryHost(() => host.state(game.id))).version;
    version = (await retryHost(() => host.act(game.id, { action: 'CLOSE', version }))).version;
    log(`  ${confirmed[q]} answers confirmed to callers`);
  }
  await retryHost(() => host.act(game.id, { action: 'END', version }));
  const results = await Promise.race([
    ended,
    sleep(o.pollMs * 3 + 60_000).then(() => {
      throw new Error('Callers did not hang up after the game ended');
    }),
  ]);

  const saved = (
    await host.request<{ total: number }[]>('GET', `/api/games/${game.id}/results`)
  ).map((r) => r.total);
  const integrity = await host.request<{ ok: boolean }>('GET', `/api/games/${game.id}/integrity`);
  const failures = results.flatMap((r) =>
    r.status === 'rejected'
      ? [r.reason instanceof Error ? r.reason.message : String(r.reason)]
      : [],
  );

  latencies.sort((a, b) => a - b);
  const pct = (p: number) =>
    Math.round(
      latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))] ?? 0,
    );
  return {
    callers: o.callers,
    finishedCalls: results.length - failures.length,
    failedCalls: failures.length,
    failures: [...new Set(failures)].slice(0, 5),
    requests: latencies.length + failedRequests,
    failedRequests,
    retriedRequests,
    latencyMs: { p50: pct(50), p95: pct(95), p99: pct(99), max: pct(100) },
    confirmed,
    saved,
    integrityOk: integrity.ok,
    durationSec: Math.round((Date.now() - started) / 1_000),
  };
}

/** The host's dashboard retries too while the server restarts. */
async function retryHost<T>(f: () => Promise<T>, tries = 30): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= tries) throw e;
      await sleep(1_000);
    }
  }
}

/** What went wrong, or an empty list when the run passed. */
export function judge(r: LoadReport, maxP95Ms: number): string[] {
  const problems: string[] = [];
  if (r.failedCalls) problems.push(`${r.failedCalls} calls failed: ${r.failures.join(' | ')}`);
  if (r.confirmed.some((c, i) => c !== r.saved[i])) {
    problems.push(`answers confirmed ${r.confirmed.join(',')} but saved ${r.saved.join(',')}`);
  }
  if (!r.integrityOk) problems.push('the score check found mismatches');
  if (r.latencyMs.p95 > maxP95Ms) problems.push(`p95 ${r.latencyMs.p95} ms is over ${maxP95Ms} ms`);
  return problems;
}
