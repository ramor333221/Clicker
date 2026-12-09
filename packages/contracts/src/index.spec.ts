import { describe, expect, it } from 'vitest';
import { CreateQuizSchema } from './index';

const question = { text: 'שאלה', options: ['א', 'ב'], correctOption: 1 };

describe('CreateQuizSchema', () => {
  it('accepts a quiz and fills in the default time limit', () => {
    const q = CreateQuizSchema.parse({ title: 'חידון', mode: 'QUIZ', questions: [question] });
    expect(q.questions[0]!.timeLimitSec).toBe(20);
  });

  it('requires a correct option in a quiz and forbids one in a poll', () => {
    expect(
      CreateQuizSchema.safeParse({
        title: 't',
        mode: 'QUIZ',
        questions: [{ ...question, correctOption: null }],
      }).success,
    ).toBe(false);
    expect(
      CreateQuizSchema.safeParse({ title: 't', mode: 'POLL', questions: [question] }).success,
    ).toBe(false);
  });

  it('rejects a correct option beyond the number of options', () => {
    expect(
      CreateQuizSchema.safeParse({
        title: 't',
        mode: 'QUIZ',
        questions: [{ ...question, correctOption: 3 }],
      }).success,
    ).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(
      CreateQuizSchema.safeParse({ title: 't', mode: 'QUIZ', questions: [question], extra: 1 })
        .success,
    ).toBe(false);
  });

  it('rejects time limits outside 5 to 60 seconds', () => {
    expect(
      CreateQuizSchema.safeParse({
        title: 't',
        mode: 'QUIZ',
        questions: [{ ...question, timeLimitSec: 90 }],
      }).success,
    ).toBe(false);
  });
});
