import { describe, expect, it } from 'vitest';
import { compareStandings, rankOf, scoreAnswer } from './scoring';

describe('scoreAnswer', () => {
  const limitMs = 20_000;

  it('gives 1000 for an instant correct answer', () => {
    expect(scoreAnswer({ correct: true, answerMs: 0, limitMs })).toBe(1000);
  });

  it('gives 500 for a correct answer at the deadline', () => {
    expect(scoreAnswer({ correct: true, answerMs: limitMs, limitMs })).toBe(500);
  });

  it('rounds the speed bonus down', () => {
    // 500 * (20000 - 3210) / 20000 = 419.75 -> 419
    expect(scoreAnswer({ correct: true, answerMs: 3_210, limitMs })).toBe(919);
  });

  it('clamps a keypress inside the grace window to 500', () => {
    expect(scoreAnswer({ correct: true, answerMs: limitMs + 900, limitMs })).toBe(500);
  });

  it('clamps negative times (clock skew) to the maximum', () => {
    expect(scoreAnswer({ correct: true, answerMs: -50, limitMs })).toBe(1000);
  });

  it('gives 0 for a wrong answer', () => {
    expect(scoreAnswer({ correct: false, answerMs: 0, limitMs })).toBe(0);
  });
});

describe('ranking', () => {
  const standings = [
    { participantId: 'a', score: 1500, totalAnswerMs: 9_000 },
    { participantId: 'b', score: 1800, totalAnswerMs: 12_000 },
    { participantId: 'c', score: 1500, totalAnswerMs: 7_000 },
  ];

  it('orders by score, then by the smaller total answer time', () => {
    expect([...standings].sort(compareStandings).map((s) => s.participantId)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });

  it('returns a 1-based rank', () => {
    expect(rankOf(standings, 'a')).toBe(3);
    expect(rankOf(standings, 'nobody')).toBeNull();
  });
});
