import type { Question } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { inGameOrder } from './game-view';

const q = (id: string, position: number, part?: [string, string]): Question => ({
  id,
  quizId: 'quiz',
  position,
  text: id,
  options: ['a', 'b'],
  correctOption: 1,
  timeLimitSec: 20,
  practice: false,
  partTitle: part?.[0] ?? null,
  partTheme: part?.[1] ?? null,
});

describe('inGameOrder parts', () => {
  const qs = [q('a', 1), q('b', 2, ['Round one', 'mint']), q('c', 3), q('d', 4, ['Finals', 'sun'])];

  it('puts each question in the last part started at or before it', () => {
    expect(inGameOrder(qs, []).map((x) => x.inPart)).toEqual([
      null,
      { title: 'Round one', theme: 'mint', number: 1, first: true },
      { title: 'Round one', theme: 'mint', number: 1, first: false },
      { title: 'Finals', theme: 'sun', number: 2, first: true },
    ]);
  });

  it("follows the game's own order: a part moves with the question that opens it", () => {
    const parts = inGameOrder(qs, ['d', 'c', 'b', 'a']).map((x) => [x.id, x.inPart?.title]);
    expect(parts).toEqual([
      ['d', 'Finals'],
      ['c', 'Finals'],
      ['b', 'Round one'],
      ['a', 'Round one'],
    ]);
  });
});
