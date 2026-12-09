import { describe, expect, it } from 'vitest';
import { replayScores, type LoggedEvent } from './integrity';

const saved = (
  participantId: string,
  questionId: string,
  points: number,
  answerMs = 1000,
): LoggedEvent => ({
  type: 'ANSWER_SAVED',
  participantId,
  questionId,
  points,
  answerMs,
});

describe('replayScores', () => {
  it('adds up each caller’s points and answer time', () => {
    const s = replayScores([
      saved('a', 'q1', 900, 2000),
      saved('a', 'q2', 700, 3000),
      saved('b', 'q1', 0),
    ]);
    expect(s.get('a')).toEqual({ score: 1600, totalAnswerMs: 5000 });
    expect(s.get('b')).toEqual({ score: 0, totalAnswerMs: 1000 });
  });

  it('counts an answer once even if it was logged twice', () => {
    expect(replayScores([saved('a', 'q1', 900), saved('a', 'q1', 900)]).get('a')?.score).toBe(900);
  });

  it('drops the points of a voided question', () => {
    const s = replayScores([
      saved('a', 'q1', 900),
      saved('a', 'q2', 800),
      { type: 'QUESTION_VOIDED', questionId: 'q2' },
    ]);
    expect(s.get('a')).toEqual({ score: 900, totalAnswerMs: 1000 });
  });

  it('counts the new answers when a voided question is played again', () => {
    const s = replayScores([
      saved('a', 'q1', 900),
      { type: 'QUESTION_VOIDED', questionId: 'q1' },
      { type: 'QUESTION_OPENED', questionId: 'q1', chosen: true },
      saved('a', 'q1', 600),
    ]);
    expect(s.get('a')?.score).toBe(600);
  });

  it('ignores events it does not score', () => {
    expect(replayScores([{ type: 'GAME_PAUSED' }, { type: 'PARTICIPANT_JOINED' }]).size).toBe(0);
  });
});
