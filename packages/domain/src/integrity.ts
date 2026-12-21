/**
 * Rebuilds every caller's score in one game from its audit log alone, so a damaged score table
 * can be checked (and the answers table cross-checked) after a restore.
 */
export type LoggedEvent =
  | {
      type: 'ANSWER_SAVED';
      participantId: string;
      questionId: string;
      points: number;
      answerMs: number;
    }
  | { type: 'QUESTION_VOIDED'; questionId: string }
  | { type: 'ANSWERS_REGRADED'; questionId: string; points: Record<string, number> }
  | { type: 'QUESTION_OPENED'; questionId: string; chosen?: boolean }
  | { type: string };

export interface ReplayedScore {
  score: number;
  totalAnswerMs: number;
}

/** `events` must be in the order they were written. */
export function replayScores(events: readonly LoggedEvent[]): Map<string, ReplayedScore> {
  // One entry per caller per question, as the answers table keeps it.
  const answers = new Map<
    string,
    { participantId: string; questionId: string; points: number; ms: number; voided: boolean }
  >();
  for (const e of events) {
    if (e.type === 'ANSWER_SAVED' && 'participantId' in e) {
      const key = `${e.participantId}|${e.questionId}`;
      if (!answers.has(key)) {
        answers.set(key, {
          participantId: e.participantId,
          questionId: e.questionId,
          points: e.points,
          ms: e.answerMs,
          voided: false,
        });
      }
    } else if (e.type === 'ANSWERS_REGRADED' && 'points' in e) {
      // The host fixed the right answer: each answer to the question has its new points.
      for (const [participantId, points] of Object.entries(e.points)) {
        const a = answers.get(`${participantId}|${e.questionId}`);
        if (a) a.points = points;
      }
    } else if (e.type === 'QUESTION_VOIDED' && 'questionId' in e) {
      for (const a of answers.values()) if (a.questionId === e.questionId) a.voided = true;
    } else if (e.type === 'QUESTION_OPENED' && 'chosen' in e && e.chosen) {
      // Replaying a question clears its voided answers, so callers can answer it again.
      for (const [k, a] of answers)
        if (a.questionId === e.questionId && a.voided) answers.delete(k);
    }
  }
  const scores = new Map<string, ReplayedScore>();
  for (const a of answers.values()) {
    const s = scores.get(a.participantId) ?? { score: 0, totalAnswerMs: 0 };
    if (!a.voided) {
      s.score += a.points;
      s.totalAnswerMs += a.ms;
    }
    scores.set(a.participantId, s);
  }
  return scores;
}
