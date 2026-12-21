import { he } from './prompts';
import { scoreAnswer } from './scoring';
import { ANSWER_GRACE_MS, WAIT_POLL_SEC } from './timing';
import type { CallStep, GameView, QuestionView } from './types';

// ---------------------------------------------------------------------------
// Prompts: what the caller hears next, independent of any telephony provider.
// ---------------------------------------------------------------------------

/** A short tone: `question` before each question, `saved` when an answer is saved. */
export type Sound = 'question' | 'saved';

export type Speech =
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number }
  /** Played only where tones are switched on; otherwise left out. */
  | { kind: 'sound'; sound: Sound };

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
   * Callers say their name each time they join a game, right after the PIN. `file` names the
   * recording (unique per caller). Absent or `needed: false` for hidden-number guests.
   */
  registration?: { needed: boolean; file: string };
  /**
   * PIN guessing limits. 'strict': many wrong PINs system-wide, so a wrong PIN ends the call at
   * once. 'locked': this number made too many wrong guesses lately and may not enter a PIN.
   * Absent means 'ok'.
   */
  pinGuard?: 'ok' | 'strict' | 'locked';
  /** The PIN is right, but the game is a trial that already has all its players. */
  full?: boolean;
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
      return onWaitingKey(ctx, call);
    case 'HEARING_QUESTION':
      // Calls from before questions stopped being read aloud: go straight to the keypad.
      return waitingRoom(ctx, call, []);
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
  return askPin(fresh, [text(he.welcome), text(he.privacyNotice)]);
}

/** The name never blocks playing: with or without a recording, the caller goes on to the game. */
function onNameRecorded(ctx: CallContext, call: CallSnapshot): Decision {
  // The telephony adapter turns a missing value into ''.
  const recorded = (ctx.input?.trim() ?? '') !== '';
  const d = call.sessionId ? waitingRoom(ctx, call, []) : askPin(call, []);
  return { ...d, effects: [{ type: 'REGISTER', recorded }, ...d.effects] };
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
    if (ctx.full) {
      return {
        prompt: say([he.trialFull, he.goodbye], { type: 'hangup' }),
        next: { ...call, step: 'FINISHED' },
        effects: [],
      };
    }
    const joined: CallSnapshot = { ...call, sessionId: game.id, pinAttempts: 0 };
    if (ctx.registration?.needed) {
      return {
        prompt: {
          speech: [text(he.joined), text(he.sayName)],
          action: {
            type: 'record',
            base: 'name',
            file: ctx.registration.file,
            maxSec: NAME_RECORD_SEC,
          },
        },
        next: { ...joined, step: 'RECORD_NAME' },
        effects: [{ type: 'JOIN', sessionId: game.id }],
      };
    }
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

  // The question and its answers are on the screen, not read aloud: a tone, then the keypad.
  const q = openFor(ctx);
  if (q && game.questionOpenedAt) {
    const remainingMs = deadlineOf(game.questionOpenedAt, q) - ctx.now.getTime();
    return askForKey({ ...call, questionHeardAt: game.questionOpenedAt }, q, remainingMs, [
      ...prefix,
      ...questionSpeech(q),
    ]);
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

/** The open question this caller may still answer, or null. */
function openFor(ctx: CallContext): QuestionView | null {
  const g = ctx.game;
  const q = g?.currentQuestion;
  if (!g || !q || g.status !== 'QUESTION_OPEN' || !g.questionOpenedAt) return null;
  if (ctx.me.answeredCurrent) return null;
  return ctx.now.getTime() < deadlineOf(g.questionOpenedAt, q) ? q : null;
}

function deadlineOf(openedAt: Date, q: QuestionView): number {
  return openedAt.getTime() + q.timeLimitSec * 1_000;
}

/**
 * A caller in the waiting room may press a key the moment the question shows on the screen,
 * before the phone has caught up: it counts as their answer.
 */
function onWaitingKey(ctx: CallContext, call: CallSnapshot): Decision {
  const input = ctx.input?.trim() ?? '';
  const q = openFor(ctx);
  if (
    q &&
    ctx.game?.questionOpenedAt &&
    /^[1-4]$/.test(input) &&
    Number(input) <= q.options.length
  ) {
    return onAnswer(ctx, {
      ...call,
      step: 'AWAITING_ANSWER',
      questionId: q.id,
      questionHeardAt: ctx.game.questionOpenedAt,
    });
  }
  return waitingRoom(ctx, call, []);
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

  // A survey question inside a quiz (no correct option) counts the vote but gives no points;
  // so does a practice question. The caller is never told whether the answer was right: the
  // screen shows that when the question closes.
  const graded = game.mode === 'QUIZ' && q.correctOption !== null;
  const scored = graded && !q.practice;
  const correct = graded && key === q.correctOption;
  const points = scored ? scoreAnswer({ correct, answerMs, limitMs }) : 0;
  const feedback: Speech[] = [sound('saved'), text(graded ? he.answerReceived : he.voteReceived)];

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

/** What a caller hears when a question opens: only a tone and "press your answer". */
function questionSpeech(q: QuestionView): Speech[] {
  return q.practice
    ? [sound('question'), text(he.practiceQuestion), text(he.pressNow)]
    : [sound('question'), text(he.pressNow)];
}

function text(t: string): Speech {
  return { kind: 'text', text: t };
}

function sound(name: Sound): Speech {
  return { kind: 'sound', sound: name };
}

function num(value: number): Speech {
  return { kind: 'number', value };
}

function say(lines: string[], action: PromptAction): Prompt {
  return { speech: lines.map(text), action };
}
