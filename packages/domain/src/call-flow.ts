import { he } from './prompts';
import { scoreAnswer } from './scoring';
import { ANSWER_GRACE_MS, WAIT_POLL_SEC } from './timing';
import type { CallStep, GameView, QuestionView } from './types';

// ---------------------------------------------------------------------------
// Prompts: what the caller hears next, independent of any telephony provider.
// ---------------------------------------------------------------------------

export type Speech = { kind: 'text'; text: string } | { kind: 'number'; value: number };

export type PromptAction =
  /** Read keypresses into a value. `base` is made unique per request by the caller of decideNext. */
  | { type: 'digits'; base: string; min: number; max: number; timeoutSec: number; allowed?: string }
  /** Waiting room: keep the line open for a few seconds, then ask the server again. */
  | { type: 'wait'; base: string; seconds: number }
  /** Play the speech, then record the caller's voice (after a tone) into `file`. */
  | { type: 'record'; base: string; file: string; maxSec: number }
  /** Play the speech, then come back to the server as soon as playback ends. */
  | { type: 'continue' }
  | { type: 'hangup' };

export interface Prompt {
  speech: Speech[];
  action: PromptAction;
}

// ---------------------------------------------------------------------------
// Input and output of one decision.
// ---------------------------------------------------------------------------

export interface CallSnapshot {
  step: CallStep;
  sessionId: string | null;
  questionId: string | null;
  questionHeardAt: Date | null;
  pinAttempts: number;
}

export interface CallContext {
  now: Date;
  /** null on the first request of a call. */
  call: CallSnapshot | null;
  /**
   * The game that matters for this request: the PIN look-up result when the call is at
   * ENTER_PIN, otherwise the call's game (or, on a new call, the game the caller already joined).
   */
  game: GameView | null;
  /** True on a new call when the caller is already in `game` (redial after a drop). */
  rejoining: boolean;
  /**
   * First-time callers record their name once. `file` names the recording (unique per caller).
   * Absent or `needed: false` for known callers and hidden-number guests.
   */
  registration?: { needed: boolean; file: string };
  /**
   * PIN guessing limits. 'strict': many wrong PINs system-wide, so a wrong PIN ends the call at
   * once. 'locked': this number made too many wrong guesses lately and may not enter a PIN.
   * Absent means 'ok'.
   */
  pinGuard?: 'ok' | 'strict' | 'locked';
  /** The value the caller entered for the input we asked for; undefined if none arrived. */
  input: string | undefined;
  me: {
    /** True when this caller has answered the current question, on any call. */
    answeredCurrent: boolean;
    /** Earliest moment this caller finished hearing the current question, in any call. */
    heardCurrentAt: Date | null;
    /** Final standing, provided when the game has ended. */
    standing: { score: number; rank: number } | null;
  };
}

export type Effect =
  | { type: 'JOIN'; sessionId: string }
  /** A PIN that matched no running game, for the guessing limits. */
  | { type: 'PIN_FAILED' }
  /** The caller finished registration; `recorded` is false when no recording came back. */
  | { type: 'REGISTER'; recorded: boolean }
  | {
      type: 'SAVE_ANSWER';
      sessionId: string;
      questionId: string;
      option: number;
      answeredAt: Date;
      answerMs: number;
      points: number;
    };

export interface Decision {
  prompt: Prompt;
  next: CallSnapshot;
  effects: Effect[];
}

export const MAX_PIN_ATTEMPTS = 3;
const PIN_TIMEOUT_SEC = 15;
/** Longest name recording, in seconds. */
export const NAME_RECORD_SEC = 3;

// ---------------------------------------------------------------------------
// The decision: one pure function per request.
// ---------------------------------------------------------------------------

export function decideNext(ctx: CallContext): Decision {
  const call = ctx.call;
  if (!call) return onNewCall(ctx);
  switch (call.step) {
    case 'RECORD_NAME':
      return onNameRecorded(ctx, call);
    case 'ENTER_PIN':
      return onPin(ctx, call);
    case 'WAITING':
      return waitingRoom(ctx, call, []);
    case 'HEARING_QUESTION':
      return onQuestionHeard(ctx, call);
    case 'AWAITING_ANSWER':
      return onAnswer(ctx, call);
    case 'FINISHED':
      return { prompt: say([he.goodbye], { type: 'hangup' }), next: call, effects: [] };
  }
}

function onNewCall(ctx: CallContext): Decision {
  const fresh: CallSnapshot = {
    step: 'ENTER_PIN',
    sessionId: null,
    questionId: null,
    questionHeardAt: null,
    pinAttempts: 0,
  };
  if (ctx.rejoining && ctx.game && ctx.game.status !== 'ENDED') {
    return waitingRoom(ctx, { ...fresh, sessionId: ctx.game.id }, [text(he.welcomeBack)]);
  }
  if (ctx.pinGuard === 'locked') {
    return {
      prompt: say([he.tooManyAttempts], { type: 'hangup' }),
      next: { ...fresh, step: 'FINISHED' },
      effects: [],
    };
  }
  if (ctx.registration?.needed) {
    return {
      prompt: {
        speech: [text(he.welcome), text(he.sayName)],
        action: {
          type: 'record',
          base: 'name',
          file: ctx.registration.file,
          maxSec: NAME_RECORD_SEC,
        },
      },
      next: { ...fresh, step: 'RECORD_NAME' },
      effects: [],
    };
  }
  return askPin(fresh, [text(he.welcome)]);
}

/** Registration never blocks joining: with or without a recording, the caller goes on to the PIN. */
function onNameRecorded(ctx: CallContext, call: CallSnapshot): Decision {
  // The telephony adapter turns a missing value into ''.
  const recorded = (ctx.input?.trim() ?? '') !== '';
  const d = askPin(call, []);
  return { ...d, effects: [{ type: 'REGISTER', recorded }] };
}

function askPin(call: CallSnapshot, prefix: Speech[]): Decision {
  return {
    prompt: {
      speech: [...prefix, text(he.enterPin)],
      action: { type: 'digits', base: 'pin', min: 6, max: 6, timeoutSec: PIN_TIMEOUT_SEC },
    },
    next: { ...call, step: 'ENTER_PIN', sessionId: null, questionId: null, questionHeardAt: null },
    effects: [],
  };
}

function onPin(ctx: CallContext, call: CallSnapshot): Decision {
  const game = ctx.game;
  if (game && game.status !== 'ENDED') {
    const joined: CallSnapshot = { ...call, sessionId: game.id, pinAttempts: 0 };
    const d = waitingRoom(ctx, joined, [text(he.joined)]);
    return { ...d, effects: [{ type: 'JOIN', sessionId: game.id }, ...d.effects] };
  }
  const attempts = call.pinAttempts + 1;
  // Only a PIN that was actually typed counts as a guess; a silent timeout does not.
  const guessed = (ctx.input?.trim() ?? '') !== '';
  const effects: Effect[] = guessed ? [{ type: 'PIN_FAILED' }] : [];
  const guard = ctx.pinGuard ?? 'ok';
  if (attempts >= MAX_PIN_ATTEMPTS || (guessed && guard !== 'ok')) {
    return {
      prompt: say([he.pinNotFound, he.tooManyAttempts], { type: 'hangup' }),
      next: { ...call, step: 'FINISHED', pinAttempts: attempts },
      effects,
    };
  }
  const d = askPin({ ...call, pinAttempts: attempts }, [text(he.pinNotFound), text(he.tryAgain)]);
  return { ...d, effects };
}

/**
 * The hub of the call: decides between hearing a question, waiting, and the final score.
 * `prefix` is spoken first (feedback, welcome). A silent re-check speaks nothing.
 */
function waitingRoom(ctx: CallContext, call: CallSnapshot, prefix: Speech[]): Decision {
  const game = ctx.game;
  if (!game) return askPin(call, prefix);

  if (game.status === 'ENDED') return finalScore(ctx, call, prefix);

  const q = game.currentQuestion;
  if (game.status === 'QUESTION_OPEN' && q && !ctx.me.answeredCurrent && !missedDeadline(ctx, q)) {
    return {
      prompt: { speech: [...prefix, ...questionSpeech(q)], action: { type: 'continue' } },
      next: { ...call, step: 'HEARING_QUESTION', questionId: q.id, questionHeardAt: null },
      effects: [],
    };
  }

  const firstWait = call.step !== 'WAITING' || prefix.length > 0;
  const status = game.status === 'PAUSED' ? [text(he.paused)] : firstWait ? [text(he.waiting)] : [];
  return {
    prompt: {
      speech: [...prefix, ...status],
      action: { type: 'wait', base: 'w', seconds: WAIT_POLL_SEC },
    },
    next: { ...call, step: 'WAITING' },
    effects: [],
  };
}

/** The caller already heard this question (maybe on an earlier call) and their time ran out. */
function missedDeadline(ctx: CallContext, q: QuestionView): boolean {
  const heard = ctx.me.heardCurrentAt;
  return !!heard && ctx.now.getTime() > deadlineOf(heard, q) + ANSWER_GRACE_MS;
}

function deadlineOf(heardAt: Date, q: QuestionView): number {
  return heardAt.getTime() + q.timeLimitSec * 1_000;
}

function onQuestionHeard(ctx: CallContext, call: CallSnapshot): Decision {
  const q = currentOpenQuestion(ctx, call);
  if (!q || ctx.me.answeredCurrent) return waitingRoom(ctx, call, []);

  // The caller's clock starts when playback ends on their own call (or earlier, if they heard it before).
  const heardAt = ctx.me.heardCurrentAt ?? ctx.now;
  const remainingMs = deadlineOf(heardAt, q) - ctx.now.getTime();
  if (remainingMs <= 0) return waitingRoom(doneWithQuestion(ctx), call, [text(he.timeUp)]);

  return askForKey({ ...call, questionHeardAt: heardAt }, q, remainingMs, [text(he.pressNow)]);
}

function askForKey(
  call: CallSnapshot,
  q: QuestionView,
  remainingMs: number,
  speech: Speech[],
): Decision {
  return {
    prompt: {
      speech,
      action: {
        type: 'digits',
        base: 'ans',
        min: 1,
        max: 1,
        timeoutSec: Math.max(1, Math.ceil(remainingMs / 1_000)),
        allowed: q.options.map((_, i) => String(i + 1)).join(''),
      },
    },
    next: { ...call, step: 'AWAITING_ANSWER', questionId: q.id },
    effects: [],
  };
}

function onAnswer(ctx: CallContext, call: CallSnapshot): Decision {
  const q = currentOpenQuestion(ctx, call);
  const game = ctx.game;
  if (!q || !game || !call.questionHeardAt) {
    return waitingRoom(doneWithQuestion(ctx), call, [text(he.timeUp)]);
  }
  if (ctx.me.answeredCurrent) return waitingRoom(ctx, call, []);

  const answerMs = ctx.now.getTime() - call.questionHeardAt.getTime();
  const limitMs = q.timeLimitSec * 1_000;
  const late = answerMs > limitMs + ANSWER_GRACE_MS;
  const input = ctx.input?.trim() ?? '';

  if (late || input === '') return waitingRoom(doneWithQuestion(ctx), call, [text(he.timeUp)]);

  const key = Number(input);
  if (!/^[1-4]$/.test(input) || key > q.options.length) {
    return askForKey(call, q, limitMs - answerMs, [text(he.invalidKey), text(he.pressNow)]);
  }

  const isQuiz = game.mode === 'QUIZ';
  const correct = isQuiz && key === q.correctOption;
  const points = isQuiz ? scoreAnswer({ correct, answerMs, limitMs }) : 0;
  const feedback: Speech[] = !isQuiz
    ? [text(he.voteReceived)]
    : correct
      ? [text(he.correct), text(he.youEarned), num(points), text(he.points)]
      : [text(he.wrong)];

  const d = waitingRoom(doneWithQuestion(ctx), call, feedback);
  return {
    ...d,
    effects: [
      {
        type: 'SAVE_ANSWER',
        sessionId: game.id,
        questionId: q.id,
        option: key,
        answeredAt: ctx.now,
        answerMs,
        points,
      },
      ...d.effects,
    ],
  };
}

/** After an answer or a timeout the caller gets no second chance at this question. */
function doneWithQuestion(ctx: CallContext): CallContext {
  return { ...ctx, me: { ...ctx.me, answeredCurrent: true } };
}

/** The question this call is on, if it is still the game's open question. */
function currentOpenQuestion(ctx: CallContext, call: CallSnapshot): QuestionView | null {
  const g = ctx.game;
  const q = g?.currentQuestion;
  if (!g || !q || g.status !== 'QUESTION_OPEN' || q.id !== call.questionId) return null;
  return q;
}

function finalScore(ctx: CallContext, call: CallSnapshot, prefix: Speech[]): Decision {
  const speech: Speech[] = [...prefix, text(he.gameOver)];
  const s = ctx.me.standing;
  if (ctx.game?.mode === 'QUIZ' && s) {
    speech.push(
      text(he.youScored),
      num(s.score),
      text(he.points),
      text(he.finishedPlace),
      num(s.rank),
    );
  } else {
    speech.push(text(he.thanksForVoting));
  }
  speech.push(text(he.goodbye));
  return {
    prompt: { speech, action: { type: 'hangup' } },
    next: { ...call, step: 'FINISHED' },
    effects: [],
  };
}

function questionSpeech(q: QuestionView): Speech[] {
  const out: Speech[] = [text(he.question), num(q.position), text(q.text)];
  q.options.forEach((label, i) => {
    out.push(text(he.forAnswer), text(label), text(he.press), num(i + 1));
  });
  return out;
}

function text(t: string): Speech {
  return { kind: 'text', text: t };
}

function num(value: number): Speech {
  return { kind: 'number', value };
}

function say(lines: string[], action: PromptAction): Prompt {
  return { speech: lines.map(text), action };
}
