export const BASE_POINTS = 500;
export const SPEED_POINTS = 500;

/**
 * Points for one quiz answer: 500 for a correct answer plus up to 500 for speed.
 *   points = 500 + floor(500 * (limit - t) / limit)
 * `answerMs` is clamped to [0, limit], so a keypress inside the grace window still scores 500.
 */
export function scoreAnswer(input: {
  correct: boolean;
  answerMs: number;
  limitMs: number;
}): number {
  if (!input.correct) return 0;
  if (input.limitMs <= 0) return BASE_POINTS;
  const t = Math.min(Math.max(input.answerMs, 0), input.limitMs);
  return BASE_POINTS + Math.floor((SPEED_POINTS * (input.limitMs - t)) / input.limitMs);
}

export interface Standing {
  participantId: string;
  score: number;
  totalAnswerMs: number;
}

/** Leaderboard order: higher score first, then the smaller total answer time. */
export function compareStandings(a: Standing, b: Standing): number {
  return b.score - a.score || a.totalAnswerMs - b.totalAnswerMs;
}

/** 1-based rank of a participant, with ties broken as in compareStandings. */
export function rankOf(standings: readonly Standing[], participantId: string): number | null {
  const sorted = [...standings].sort(compareStandings);
  const i = sorted.findIndex((s) => s.participantId === participantId);
  return i === -1 ? null : i + 1;
}
