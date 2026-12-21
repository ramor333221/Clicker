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
    questionOpenedAt: t0,
    questionCloseAt: at(21.5),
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

/** What the caller hears in words; tones are checked on their own. */
const texts = (speech: Speech[]) =>
  speech.flatMap((s) => (s.kind === 'sound' ? [] : [s.kind === 'text' ? s.text : String(s.value)]));
const sounds = (speech: Speech[]) => speech.flatMap((s) => (s.kind === 'sound' ? [s.sound] : []));

describe('decideNext: joining', () => {
  it('greets a new caller and asks for the PIN', () => {
    const d = decideNext(ctx({ call: null, game: null }));
    expect(texts(d.prompt.speech)).toEqual([he.welcome, he.privacyNotice, he.enterPin]);
    expect(d.prompt.action).toMatchObject({ type: 'digits', base: 'pin', min: 6, max: 6 });
    expect(d.next.step).toBe('ENTER_PIN');
  });

  it('sends a redialling caller straight back to the live question', () => {
    const d = decideNext(ctx({ call: null, rejoining: true }));
    expect(texts(d.prompt.speech)).toEqual([he.welcomeBack, he.pressNow]);
    expect(d.next).toMatchObject({ step: 'AWAITING_ANSWER', sessionId: 'g1', questionId: 'q1' });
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

  it('joins during an open question and goes straight to the keypad, on the same clock', () => {
    const d = decideNext(
      ctx({ call: call({ step: 'ENTER_PIN', sessionId: null }), now: at(5), input: '123456' }),
    );
    expect(d.effects[0]).toEqual({ type: 'JOIN', sessionId: 'g1' });
    expect(d.prompt.action).toMatchObject({ type: 'digits', base: 'ans', timeoutSec: 15 });
    expect(d.next).toMatchObject({ step: 'AWAITING_ANSWER', questionHeardAt: t0 });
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

  it('asks for the PIN first, then the name, on joining a game', () => {
    const start = decideNext(ctx({ call: null, game: null, registration: firstCall }));
    expect(texts(start.prompt.speech)).toEqual([he.welcome, he.privacyNotice, he.enterPin]);

    const d = decideNext(
      ctx({
        call: call({ step: 'ENTER_PIN', sessionId: null }),
        game: game({ status: 'LOBBY', currentQuestion: null }),
        input: '123456',
        registration: firstCall,
      }),
    );
    expect(texts(d.prompt.speech)).toEqual([he.joined, he.sayName]);
    expect(d.prompt.action).toEqual({ type: 'record', base: 'name', file: 'p1', maxSec: 3 });
    expect(d.next).toMatchObject({ step: 'RECORD_NAME', sessionId: 'g1' });
    expect(d.effects).toEqual([{ type: 'JOIN', sessionId: 'g1' }]);
  });

  it('saves the name and goes on to the game', () => {
    const d = decideNext(
      ctx({
        call: call({ step: 'RECORD_NAME' }),
        game: game({ status: 'LOBBY', currentQuestion: null }),
        input: 'names/p1.wav',
      }),
    );
    expect(d.effects).toEqual([{ type: 'REGISTER', recorded: true }]);
    expect(d.next.step).toBe('WAITING');
  });

  it('lets a silent caller go on without a recording', () => {
    const d = decideNext(ctx({ call: call({ step: 'RECORD_NAME' }), input: '' }));
    expect(d.effects[0]).toEqual({ type: 'REGISTER', recorded: false });
    expect(d.next.step).toBe('AWAITING_ANSWER');
  });

  it('does not treat a recording as a PIN', () => {
    const d = decideNext(
      ctx({ call: call({ step: 'RECORD_NAME', sessionId: null }), game: game(), input: '123456' }),
    );
    expect(d.effects.some((e) => e.type === 'JOIN')).toBe(false);
  });

  it('skips the name for a hidden-number guest', () => {
    const d = decideNext(
      ctx({
        call: call({ step: 'ENTER_PIN', sessionId: null }),
        game: game({ status: 'LOBBY', currentQuestion: null }),
        input: '123456',
        registration: { needed: false, file: 'p1' },
      }),
    );
    expect(d.prompt.action.type).toBe('wait');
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

  it('does not read the question: a tone, "press your answer", and the keypad', () => {
    const d = decideNext(ctx({ now: at(3) }));
    expect(sounds(d.prompt.speech)).toEqual(['question']);
    expect(texts(d.prompt.speech)).toEqual([he.pressNow]);
    expect(d.prompt.action).toEqual({
      type: 'digits',
      base: 'ans',
      min: 1,
      max: 1,
      timeoutSec: 17,
      allowed: '123',
    });
    expect(d.next).toMatchObject({
      step: 'AWAITING_ANSWER',
      questionId: 'q1',
      questionHeardAt: t0,
    });
  });

  it('counts a key pressed in the waiting room as soon as the question is on the screen', () => {
    const d = decideNext(ctx({ now: at(2), input: '2' }));
    expect(d.effects[0]).toMatchObject({ type: 'SAVE_ANSWER', option: 2, answerMs: 2_000 });
    expect(texts(d.prompt.speech)[0]).toBe(he.answerReceived);
  });

  it('ignores a key pressed in the waiting room when no question is open', () => {
    const d = decideNext(ctx({ game: game({ status: 'QUESTION_CLOSED' }), input: '2' }));
    expect(d.effects).toEqual([]);
    expect(d.next.step).toBe('WAITING');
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

  it('moves a call still in the old "hearing" step to the keypad, on the clock from the screen', () => {
    const d = decideNext(ctx({ call: hearing, now: at(12) }));
    expect(d.next).toMatchObject({ step: 'AWAITING_ANSWER', questionHeardAt: t0 });
    expect(d.prompt.action).toMatchObject({ timeoutSec: 8 });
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
    // The caller hears only that the answer was saved, never whether it was right.
    expect(texts(d.prompt.speech)[0]).toBe(he.answerReceived);
    expect(texts(d.prompt.speech)).not.toContain('875');
    expect(d.next.step).toBe('WAITING');
  });

  it('saves a wrong answer with 0 points', () => {
    const d = decideNext(ctx({ call: awaiting, now: at(5), input: '1' }));
    expect(d.effects[0]).toMatchObject({ option: 1, points: 0 });
    expect(texts(d.prompt.speech)[0]).toBe(he.answerReceived);
    expect(sounds(d.prompt.speech)).toEqual(['saved']);
  });

  it('records a poll vote without points', () => {
    const d = decideNext(
      ctx({ call: awaiting, now: at(5), input: '3', game: game({ mode: 'POLL' }) }),
    );
    expect(d.effects[0]).toMatchObject({ option: 3, points: 0 });
    expect(texts(d.prompt.speech)[0]).toBe(he.voteReceived);
  });

  it('counts a survey question inside a quiz as a vote, without points', () => {
    const d = decideNext(
      ctx({
        call: awaiting,
        now: at(2),
        input: '2',
        game: game({ currentQuestion: { ...q1, correctOption: null } }),
      }),
    );
    expect(d.effects[0]).toMatchObject({ option: 2, points: 0 });
    expect(texts(d.prompt.speech)[0]).toBe(he.voteReceived);
    expect(sounds(d.prompt.speech)).toEqual(['saved']);
  });

  it('a practice question scores nothing', () => {
    const practice = game({ currentQuestion: { ...q1, practice: true } });
    const right = decideNext(ctx({ call: awaiting, now: at(2), input: '2', game: practice }));
    expect(right.effects[0]).toMatchObject({ option: 2, points: 0 });
    expect(texts(right.prompt.speech)[0]).toBe(he.answerReceived);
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
