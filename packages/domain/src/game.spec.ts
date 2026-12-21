import { describe, expect, it } from 'vitest';
import {
  closeQuestion,
  effectiveStatus,
  endGame,
  generatePin,
  openNextQuestion,
  openQuestionAt,
  pauseGame,
  resumeGame,
  revealAnswer,
  voidQuestion,
  type QuestionRef,
  type SessionState,
} from './game';
import { computeCloseAt } from './timing';
import { DomainError } from './types';

const t0 = new Date('2026-12-09T10:00:00.000Z');
const at = (sec: number) => new Date(t0.getTime() + sec * 1_000);

const questions: QuestionRef[] = [
  { id: 'q2', position: 2, text: 'שאלה שנייה', options: ['א', 'ב'], timeLimitSec: 10 },
  { id: 'q1', position: 1, text: 'שאלה ראשונה', options: ['א', 'ב', 'ג'], timeLimitSec: 20 },
];

const lobby: SessionState = {
  status: 'LOBBY',
  currentQuestionId: null,
  questionOpenedAt: null,
  questionCloseAt: null,
  pausedAt: null,
  pausedFrom: null,
  answerRevealed: false,
};

function apply(s: SessionState, t: { patch: Partial<SessionState> }): SessionState {
  return { ...s, ...t.patch };
}

describe('game state machine', () => {
  it('opens the first question by position from the lobby', () => {
    const t = openNextQuestion(lobby, questions, t0);
    expect(t.patch.status).toBe('QUESTION_OPEN');
    expect(t.patch.currentQuestionId).toBe('q1');
    expect(t.patch.questionCloseAt).toEqual(computeCloseAt(t0, questions[1]!));
    expect(t.event.type).toBe('QUESTION_OPENED');
  });

  it('closes a question for everyone after its close time without any host action', () => {
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    expect(effectiveStatus(open, at(1))).toBe('QUESTION_OPEN');
    expect(effectiveStatus(open, open.questionCloseAt!)).toBe('QUESTION_CLOSED');
  });

  it('refuses to open a question while one is still open', () => {
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    expect(() => openNextQuestion(open, questions, at(1))).toThrow(DomainError);
  });

  it('opens the next question once the current one has timed out', () => {
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    const t = openNextQuestion(open, questions, at(600));
    expect(t.patch.currentQuestionId).toBe('q2');
  });

  it('reports when there are no more questions', () => {
    let s = apply(lobby, openNextQuestion(lobby, questions, t0));
    s = apply(s, closeQuestion(s, at(5)));
    s = apply(s, openNextQuestion(s, questions, at(6)));
    s = apply(s, closeQuestion(s, at(7)));
    expect(() => openNextQuestion(s, questions, at(8))).toThrowError(
      expect.objectContaining({ code: 'NO_MORE_QUESTIONS' }),
    );
  });

  it('closing early moves the close time to now', () => {
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    const t = closeQuestion(open, at(3));
    expect(t.patch).toMatchObject({ status: 'QUESTION_CLOSED', questionCloseAt: at(3) });
    expect(t.event).toMatchObject({ type: 'QUESTION_CLOSED', early: true });
  });

  it('a break stops the clock of an open question, which goes on with the time it had left', () => {
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    const paused = apply(open, pauseGame(open, at(5)));
    expect(paused.status).toBe('PAUSED');
    // Long after its time would have ended, it is a break and not a closed question.
    expect(effectiveStatus(paused, at(65))).toBe('PAUSED');

    const r = resumeGame(paused, at(65));
    expect(r.shiftMs).toBe(60_000);
    expect(r.patch.status).toBe('QUESTION_OPEN');
    expect(r.patch.questionCloseAt!.getTime()).toBe(open.questionCloseAt!.getTime() + 60_000);
    expect(effectiveStatus(apply(paused, r), at(65))).toBe('QUESTION_OPEN');
  });

  it('cannot resume a game that is not paused', () => {
    expect(() => resumeGame(lobby, t0)).toThrowError(
      expect.objectContaining({ code: 'NOT_PAUSED' }),
    );
  });

  it('ends from any state but only once', () => {
    const ended = apply(lobby, endGame(lobby, t0));
    expect(ended.status).toBe('ENDED');
    expect(() => endGame(ended, at(1))).toThrow(DomainError);
  });

  it('generates 6-digit PINs that do not start with 0', () => {
    expect(generatePin(() => 0)).toBe('100000');
    expect(generatePin(() => 0.999999)).toBe('999999');
    expect(generatePin()).toMatch(/^[1-9]\d{5}$/);
  });

  it('reveals the answer only after the question closed, and only once', () => {
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    expect(() => revealAnswer(open, at(1))).toThrow(DomainError);
    const closed = apply(open, closeQuestion(open, at(2)));
    const revealed = apply(closed, revealAnswer(closed, at(3)));
    expect(revealed.answerRevealed).toBe(true);
    expect(() => revealAnswer(revealed, at(4))).toThrow(DomainError);
  });

  it('can reveal after the question timed out without a host close', () => {
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    expect(revealAnswer(open, at(600)).patch.answerRevealed).toBe(true);
  });

  it('hides the previous answer again when the next question opens', () => {
    let s = apply(lobby, openNextQuestion(lobby, questions, t0));
    s = apply(s, closeQuestion(s, at(1)));
    s = apply(s, revealAnswer(s, at(2)));
    expect(openNextQuestion(s, questions, at(3)).patch.answerRevealed).toBe(false);
  });

  it('voiding an open question closes it at once', () => {
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    const t = voidQuestion(open, at(4));
    expect(t.patch).toMatchObject({ status: 'QUESTION_CLOSED', questionCloseAt: at(4) });
    expect(t.event).toEqual({ type: 'QUESTION_VOIDED', questionId: 'q1' });
  });

  it('resumes from a chosen question, earlier or later than the current one', () => {
    const t = openQuestionAt(lobby, questions, 2, t0);
    expect(t.patch).toMatchObject({
      status: 'QUESTION_OPEN',
      currentQuestionId: 'q2',
      answerRevealed: false,
    });
    expect(t.event).toMatchObject({
      type: 'QUESTION_OPENED',
      questionId: 'q2',
      position: 2,
      chosen: true,
    });

    const closed = apply(apply(lobby, t), closeQuestion(apply(lobby, t), at(5)));
    expect(openQuestionAt(closed, questions, 1, at(6)).patch.currentQuestionId).toBe('q1');
  });

  it('refuses to resume from a question that does not exist, or while one is open', () => {
    expect(() => openQuestionAt(lobby, questions, 3, t0)).toThrow(DomainError);
    const open = apply(lobby, openNextQuestion(lobby, questions, t0));
    expect(() => openQuestionAt(open, questions, 2, at(1))).toThrow(DomainError);
  });

  it('cannot void from the lobby', () => {
    expect(() => voidQuestion(lobby, t0)).toThrow(DomainError);
  });
});
