import { describe, expect, it } from 'vitest';
import { CreateQuizSchema } from './index';

const question = { text: 'שאלה', options: ['א', 'ב'], correctOption: 1 };

describe('CreateQuizSchema', () => {
  it('accepts a quiz and fills in the default time limit', () => {
    const q = CreateQuizSchema.parse({ title: 'חידון', mode: 'QUIZ', questions: [question] });
    expect(q.questions[0]!.timeLimitSec).toBe(20);
  });

  it('needs one scored question in a quiz, allows survey questions beside it, forbids answers in a poll', () => {
    const survey = { ...question, correctOption: null };
    expect(
      CreateQuizSchema.safeParse({ title: 't', mode: 'QUIZ', questions: [survey] }).success,
    ).toBe(false);
    expect(
      CreateQuizSchema.safeParse({ title: 't', mode: 'QUIZ', questions: [question, survey] })
        .success,
    ).toBe(true);
    expect(
      CreateQuizSchema.safeParse({ title: 't', mode: 'POLL', questions: [question] }).success,
    ).toBe(false);
  });

  it('allows a practice round only as the first question of a quiz', () => {
    const practice = { ...question, practice: true };
    const ok = (mode: string, questions: unknown[]) =>
      CreateQuizSchema.safeParse({ title: 't', mode, questions }).success;
    expect(ok('QUIZ', [practice, question])).toBe(true);
    expect(ok('QUIZ', [question, practice])).toBe(false);
    expect(ok('QUIZ', [practice])).toBe(false); // nothing left that scores
    expect(ok('QUIZ', [{ ...practice, correctOption: null }, question])).toBe(false);
  });

  it('lets any question start a part with a title and a known theme', () => {
    const ok = (part: unknown) =>
      CreateQuizSchema.safeParse({ title: 't', mode: 'QUIZ', questions: [{ ...question, part }] })
        .success;
    expect(ok({ title: 'חלק ראשון', theme: 'mint' })).toBe(true);
    expect(ok(null)).toBe(true);
    expect(ok({ title: '  ', theme: 'mint' })).toBe(false);
    expect(ok({ title: 'x', theme: 'plaid' })).toBe(false);
    expect(
      CreateQuizSchema.parse({ title: 't', mode: 'QUIZ', questions: [question] }).questions[0]!
        .part,
    ).toBeNull();
  });

  it('takes a long part title and an optional final message', () => {
    const parse = (extra: object, part: unknown = null) =>
      CreateQuizSchema.safeParse({
        title: 't',
        mode: 'QUIZ',
        questions: [{ ...question, part }],
        ...extra,
      });
    expect(parse({}, { title: 'א'.repeat(160), theme: 'sky' }).success).toBe(true);
    expect(parse({}, { title: 'א'.repeat(161), theme: 'sky' }).success).toBe(false);
    const empty = parse({ finalMessage: '   ' });
    expect(empty.success && empty.data.finalMessage).toBeNull();
    expect(parse({ finalMessage: 'תודה!' }).success).toBe(true);
    expect(parse({ finalMessage: 'x'.repeat(301) }).success).toBe(false);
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
