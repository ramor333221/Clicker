import { describe, expect, it } from 'vitest';
import { decideNext, type CallContext, type CallSnapshot, type Speech } from './call-flow';
import { he } from './prompts';
import type { GameView, QuestionView } from './types';

const t0 = new Date('2026-12-09T10:00:00.000Z');
const at = (sec: number) => new Date(t0.getTime() + sec * 1_000);

const q1: QuestionView = {
  id: 'q1',
  position: 1,
  text: 'כמה ספרים בתורה',
  options: ['ארבעה', 'חמישה', 'שישה'],
  correctOption: 2,
  timeLimitSec: 20,
};

function game(over: Partial<GameView> = {}): GameView {
  return {
    id: 'g1',
    mode: 'QUIZ',
    status: 'QUESTION_OPEN',
    currentQuestion: q1,
    questionCloseAt: at(60),
    ...over,
  };
}

function call(over: Partial<CallSnapshot> = {}): CallSnapshot {
  return {
    step: 'WAITING',
    sessionId: 'g1',
    questionId: null,
    questionHeardAt: null,
    pinAttempts: 0,
    ...over,
  };
}

function ctx(over: Partial<CallContext> = {}): CallContext {
  return {
    now: t0,
    call: call(),
    game: game(),
    rejoining: false,
    input: undefined,
    me: { answeredCurrent: false, heardCurrentAt: null, standing: null },
    ...over,
  };
}

const texts = (speech: Speech[]) =>
  speech.map((s) => (s.kind === 'text' ? s.text : String(s.value)));

describe('decideNext: joining', () => {
  it('greets a new caller and asks for the PIN', () => {
    const d = decideNext(ctx({ call: null, game: null }));
    expect(texts(d.prompt.speech)).toEqual([he.welcome, he.enterPin]);
    expect(d.prompt.action).toMatchObject({ type: 'digits', base: 'pin', min: 6, max: 6 });
    expect(d.next.step).toBe('ENTER_PIN');
  });

  it('sends a redialling caller straight back to the live question', () => {
    const d = decideNext(ctx({ call: null, rejoining: true }));
    expect(texts(d.prompt.speech)[0]).toBe(he.welcomeBack);
    expect(texts(d.prompt.speech)).toContain(q1.text);
    expect(d.next).toMatchObject({ step: 'HEARING_QUESTION', sessionId: 'g1', questionId: 'q1' });
  });

  it('joins a game in the lobby and waits', () => {
    const d = decideNext(
      ctx({
        call: call({ step: 'ENTER_PIN', sessionId: null }),
        game: game({ status: 'LOBBY', currentQuestion: null }),
        input: '123456',
      }),
    );
    expect(d.effects).toEqual([{ type: 'JOIN', sessionId: 'g1' }]);
    expect(texts(d.prompt.speech)).toEqual([he.joined, he.waiting]);
    expect(d.prompt.action).toMatchObject({ type: 'wait', base: 'w' });
    expect(d.next).toMatchObject({ step: 'WAITING', sessionId: 'g1' });
  });

  it('joins during an open question and plays it immediately', () => {
    const d = decideNext(
      ctx({ call: call({ step: 'ENTER_PIN', sessionId: null }), input: '123456' }),
    );
    expect(d.effects[0]).toEqual({ type: 'JOIN', sessionId: 'g1' });
    expect(d.prompt.action).toEqual({ type: 'continue' });
    expect(d.next.step).toBe('HEARING_QUESTION');
  });

  it('asks again after a wrong PIN and hangs up after the third', () => {
    const first = decideNext(
      ctx({ call: call({ step: 'ENTER_PIN', sessionId: null }), game: null, input: '000000' }),
    );
    expect(texts(first.prompt.speech)).toEqual([he.pinNotFound, he.tryAgain, he.enterPin]);
    expect(first.next.pinAttempts).toBe(1);

    const third = decideNext(
      ctx({
        call: call({ step: 'ENTER_PIN', sessionId: null, pinAttempts: 2 }),
        game: null,
        input: '000000',
      }),
    );
    expect(third.prompt.action).toEqual({ type: 'hangup' });
    expect(third.next.step).toBe('FINISHED');
  });

  it('treats the PIN of an ended game as not found', () => {
    const d = decideNext(
      ctx({
        call: call({ step: 'ENTER_PIN', sessionId: null }),
        game: game({ status: 'ENDED' }),
        input: '123456',
      }),
    );
    expect(d.effects).toEqual([{ type: 'PIN_FAILED' }]);
    expect(d.next.pinAttempts).toBe(1);
  });
});

describe('decideNext: registration', () => {
  const firstCall = { needed: true, file: 'p1' };

  it('asks a first-time caller to say their name before the PIN', () => {
    const d = decideNext(ctx({ call: null, game: null, registration: firstCall }));
    expect(texts(d.prompt.speech)).toEqual([he.welcome, he.sayName]);
    expect(d.prompt.action).toEqual({ type: 'record', base: 'name', file: 'p1', maxSec: 3 });
    expect(d.next.step).toBe('RECORD_NAME');
    expect(d.effects).toEqual([]);
  });

  it('saves the registration and asks for the PIN once the name is recorded', () => {
    const d = decideNext(
      ctx({
        call: call({ step: 'RECORD_NAME', sessionId: null }),
        game: null,
        input: 'names/p1.wav',
      }),
    );
    expect(d.effects).toEqual([{ type: 'REGISTER', recorded: true }]);
    expect(texts(d.prompt.speech)).toEqual([he.enterPin]);
    expect(d.next.step).toBe('ENTER_PIN');
  });

  it('lets a silent caller go on without a recording', () => {
    const d = decideNext(
      ctx({ call: call({ step: 'RECORD_NAME', sessionId: null }), game: null, input: '' }),
    );
    expect(d.effects).toEqual([{ type: 'REGISTER', recorded: false }]);
    expect(d.next.step).toBe('ENTER_PIN');
  });

  it('does not treat a recording as a PIN', () => {
    const d = decideNext(
      ctx({ call: call({ step: 'RECORD_NAME', sessionId: null }), game: game(), input: '123456' }),
    );
    expect(d.effects.some((e) => e.type === 'JOIN')).toBe(false);
  });

  it('skips recording for a known caller', () => {
    const d = decideNext(
      ctx({ call: null, game: null, registration: { needed: false, file: 'p1' } }),
    );
    expect(d.prompt.action.type).toBe('digits');
  });

  it('sends a redialling caller back into the game even if never registered', () => {
    const d = decideNext(ctx({ call: null, rejoining: true, registration: firstCall }));
    expect(texts(d.prompt.speech)[0]).toBe(he.welcomeBack);
    expect(d.prompt.action.type).not.toBe('record');
  });
});

describe('decideNext: PIN guessing limits', () => {
  const atPin = call({ step: 'ENTER_PIN', sessionId: null });

  it('counts every wrong PIN that was typed, but not a silent timeout', () => {
    expect(decideNext(ctx({ call: atPin, game: null, input: '111111' })).effects).toEqual([
      { type: 'PIN_FAILED' },
    ]);
    expect(decideNext(ctx({ call: atPin, game: null, input: '' })).effects).toEqual([]);
  });

  it('hangs up after one wrong PIN while guessing is high system-wide', () => {
    const d = decideNext(ctx({ call: atPin, game: null, input: '111111', pinGuard: 'strict' }));
    expect(d.prompt.action.type).toBe('hangup');
    expect(d.next.step).toBe('FINISHED');
  });

  it('still lets a correct PIN in while guessing is high system-wide', () => {
    const d = decideNext(
      ctx({
        call: atPin,
        game: game({ status: 'LOBBY', currentQuestion: null }),
        input: '123456',
        pinGuard: 'strict',
      }),
    );
    expect(d.effects).toEqual([{ type: 'JOIN', sessionId: 'g1' }]);
  });

  it('refuses a number that guessed too often, before it can type anything', () => {
    const d = decideNext(ctx({ call: null, game: null, pinGuard: 'locked' }));
    expect(texts(d.prompt.speech)).toEqual([he.tooManyAttempts]);
    expect(d.prompt.action.type).toBe('hangup');
  });

  it('lets a locked number back into a game it already joined', () => {
    const d = decideNext(ctx({ call: null, rejoining: true, pinGuard: 'locked' }));
    expect(texts(d.prompt.speech)[0]).toBe(he.welcomeBack);
  });
});

describe('decideNext: waiting room', () => {
  it('re-checks silently while nothing changes', () => {
    const d = decideNext(ctx({ game: game({ status: 'QUESTION_CLOSED' }) }));
    expect(d.prompt.speech).toEqual([]);
    expect(d.prompt.action).toMatchObject({ type: 'wait' });
  });

  it('tells callers about a pause', () => {
    const d = decideNext(ctx({ game: game({ status: 'PAUSED' }) }));
    expect(texts(d.prompt.speech)).toEqual([he.paused]);
  });

  it('plays a newly opened question with every option and its key', () => {
    const d = decideNext(ctx());
    const spoken = texts(d.prompt.speech);
    expect(spoken).toEqual([
      he.question,
      '1',
      q1.text,
      he.forAnswer,
      'ארבעה',
      he.press,
      '1',
      he.forAnswer,
      'חמישה',
      he.press,
      '2',
      he.forAnswer,
      'שישה',
      he.press,
      '3',
    ]);
    expect(d.next).toMatchObject({
      step: 'HEARING_QUESTION',
      questionId: 'q1',
      questionHeardAt: null,
    });
  });

  it('does not replay a question the caller already answered', () => {
    const d = decideNext(
      ctx({ me: { answeredCurrent: true, heardCurrentAt: at(-5), standing: null } }),
    );
    expect(d.next.step).toBe('WAITING');
  });

  it('does not replay a question whose deadline the caller already missed on an earlier call', () => {
    const d = decideNext(
      ctx({ now: at(30), me: { answeredCurrent: false, heardCurrentAt: at(0), standing: null } }),
    );
    expect(d.next.step).toBe('WAITING');
  });

  it('announces the final score and rank, then hangs up', () => {
    const d = decideNext(
      ctx({
        game: game({ status: 'ENDED' }),
        me: { answeredCurrent: true, heardCurrentAt: null, standing: { score: 3250, rank: 4 } },
      }),
    );
    expect(texts(d.prompt.speech)).toEqual([
      he.gameOver,
      he.youScored,
      '3250',
      he.points,
      he.finishedPlace,
      '4',
      he.goodbye,
    ]);
    expect(d.prompt.action).toEqual({ type: 'hangup' });
    expect(d.next.step).toBe('FINISHED');
  });

  it('thanks poll voters without a score', () => {
    const d = decideNext(ctx({ game: game({ status: 'ENDED', mode: 'POLL' }) }));
    expect(texts(d.prompt.speech)).toEqual([he.gameOver, he.thanksForVoting, he.goodbye]);
  });
});

describe('decideNext: answering', () => {
  const hearing = call({ step: 'HEARING_QUESTION', questionId: 'q1' });
  const awaiting = call({ step: 'AWAITING_ANSWER', questionId: 'q1', questionHeardAt: t0 });

  it("starts the caller's clock when playback ends and asks for a key", () => {
    const d = decideNext(ctx({ call: hearing, now: at(8) }));
    expect(d.next).toMatchObject({ step: 'AWAITING_ANSWER', questionHeardAt: at(8) });
    expect(d.prompt.action).toEqual({
      type: 'digits',
      base: 'ans',
      min: 1,
      max: 1,
      timeoutSec: 20,
      allowed: '123',
    });
  });

  it('keeps the earlier start time when a caller hears the question again after redialling', () => {
    const d = decideNext(
      ctx({
        call: hearing,
        now: at(12),
        me: { answeredCurrent: false, heardCurrentAt: at(2), standing: null },
      }),
    );
    expect(d.next.questionHeardAt).toEqual(at(2));
    expect(d.prompt.action).toMatchObject({ timeoutSec: 10 });
  });

  it('scores a correct answer by speed and saves it', () => {
    const d = decideNext(ctx({ call: awaiting, now: at(5), input: '2' }));
    // 500 + floor(500 * 15/20) = 875
    expect(d.effects).toEqual([
      {
        type: 'SAVE_ANSWER',
        sessionId: 'g1',
        questionId: 'q1',
        option: 2,
        answeredAt: at(5),
        answerMs: 5_000,
        points: 875,
      },
    ]);
    expect(texts(d.prompt.speech).slice(0, 4)).toEqual([
      he.correct,
      he.youEarned,
      '875',
      he.points,
    ]);
    expect(d.next.step).toBe('WAITING');
  });

  it('saves a wrong answer with 0 points', () => {
    const d = decideNext(ctx({ call: awaiting, now: at(5), input: '1' }));
    expect(d.effects[0]).toMatchObject({ option: 1, points: 0 });
    expect(texts(d.prompt.speech)[0]).toBe(he.wrong);
  });

  it('records a poll vote without points', () => {
    const d = decideNext(
      ctx({ call: awaiting, now: at(5), input: '3', game: game({ mode: 'POLL' }) }),
    );
    expect(d.effects[0]).toMatchObject({ option: 3, points: 0 });
    expect(texts(d.prompt.speech)[0]).toBe(he.voteReceived);
  });

  it('asks again after an invalid key, with the remaining time', () => {
    const d = decideNext(ctx({ call: awaiting, now: at(6), input: '9' }));
    expect(d.effects).toEqual([]);
    expect(texts(d.prompt.speech)).toEqual([he.invalidKey, he.pressNow]);
    expect(d.prompt.action).toMatchObject({ type: 'digits', timeoutSec: 14 });
  });

  it('rejects key 4 when the question has three options', () => {
    const d = decideNext(ctx({ call: awaiting, now: at(6), input: '4' }));
    expect(d.effects).toEqual([]);
  });

  it('on timeout says time is up and waits, without replaying the question', () => {
    const d = decideNext(ctx({ call: awaiting, now: at(20), input: undefined }));
    expect(d.effects).toEqual([]);
    expect(texts(d.prompt.speech)[0]).toBe(he.timeUp);
    expect(d.next.step).toBe('WAITING');
  });

  it('accepts a keypress inside the grace window at the minimum score', () => {
    const d = decideNext(ctx({ call: awaiting, now: new Date(t0.getTime() + 21_000), input: '2' }));
    expect(d.effects[0]).toMatchObject({ points: 500 });
  });

  it('ignores a keypress after the grace window', () => {
    const d = decideNext(ctx({ call: awaiting, now: at(22), input: '2' }));
    expect(d.effects).toEqual([]);
    expect(texts(d.prompt.speech)[0]).toBe(he.timeUp);
  });

  it('ignores an answer to a question the host has already closed', () => {
    const d = decideNext(
      ctx({ call: awaiting, now: at(5), input: '2', game: game({ status: 'QUESTION_CLOSED' }) }),
    );
    expect(d.effects).toEqual([]);
  });

  it('ignores an answer to a question that is no longer current', () => {
    const d = decideNext(
      ctx({
        call: awaiting,
        now: at(5),
        input: '2',
        game: game({ currentQuestion: { ...q1, id: 'q2' } }),
      }),
    );
    expect(d.effects).toEqual([]);
  });
});
