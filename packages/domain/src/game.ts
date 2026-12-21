import { DomainError, type SessionStatus } from './types';
import { computeCloseAt } from './timing';

/** The persisted fields of a game that host actions read and change. */
export interface SessionState {
  status: SessionStatus;
  currentQuestionId: string | null;
  questionOpenedAt: Date | null;
  questionCloseAt: Date | null;
  pausedAt: Date | null;
  pausedFrom: SessionStatus | null;
  /** The host has shown the correct answer of the current question. */
  answerRevealed: boolean;
}

export interface QuestionRef {
  id: string;
  position: number;
  text: string;
  options: readonly string[];
  timeLimitSec: number;
}

export type GameEvent =
  | {
      type: 'QUESTION_OPENED';
      questionId: string;
      position: number;
      closeAt: string;
      /** The host chose this question (resume from question N) instead of taking the next one. */
      chosen?: true;
    }
  | { type: 'QUESTION_CLOSED'; questionId: string; early: boolean }
  | { type: 'GAME_PAUSED' }
  | { type: 'GAME_RESUMED'; pausedMs: number }
  | { type: 'ANSWER_REVEALED'; questionId: string }
  | { type: 'QUESTION_VOIDED'; questionId: string }
  | { type: 'GAME_ENDED' };

export interface Transition {
  patch: Partial<SessionState> & { endedAt?: Date };
  event: GameEvent;
}

/** Timers are data: an open question past its close time is closed, whoever asks. */
export function effectiveStatus(s: SessionState, now: Date): SessionStatus {
  if (s.status === 'QUESTION_OPEN' && s.questionCloseAt && now >= s.questionCloseAt) {
    return 'QUESTION_CLOSED';
  }
  return s.status;
}

/**
 * The status as callers live it: a break does not stop the clock, so a question that was open when
 * the break began can still be answered until its time is over.
 */
export function callerStatus(s: SessionState, now: Date): SessionStatus {
  if (s.status === 'PAUSED' && s.pausedFrom === 'QUESTION_OPEN') {
    const open = !s.questionCloseAt || now < s.questionCloseAt;
    return open ? 'QUESTION_OPEN' : 'PAUSED';
  }
  return effectiveStatus(s, now);
}

/** The question after the current one, by position; the first one from the lobby. */
export function nextQuestion(
  s: SessionState,
  questions: readonly QuestionRef[],
): QuestionRef | undefined {
  const sorted = [...questions].sort((a, b) => a.position - b.position);
  if (!s.currentQuestionId) return sorted[0];
  const current = sorted.find((q) => q.id === s.currentQuestionId);
  if (!current) return sorted[0];
  return sorted.find((q) => q.position > current.position);
}

export function openNextQuestion(
  s: SessionState,
  questions: readonly QuestionRef[],
  now: Date,
): Transition {
  const status = effectiveStatus(s, now);
  if (status !== 'LOBBY' && status !== 'QUESTION_CLOSED') {
    throw new DomainError('INVALID_TRANSITION', `Cannot open a question while ${status}`);
  }
  const q = nextQuestion(s, questions);
  if (!q) throw new DomainError('NO_MORE_QUESTIONS', 'There are no more questions');
  return openQuestion(q, now);
}

/**
 * Resume from question N: opens the question at `position`, earlier or later than the current
 * one. Used after a restore or a disrupted question. Callers who already answered it keep
 * their answer and are not asked again.
 */
export function openQuestionAt(
  s: SessionState,
  questions: readonly QuestionRef[],
  position: number,
  now: Date,
): Transition {
  const status = effectiveStatus(s, now);
  if (status !== 'LOBBY' && status !== 'QUESTION_CLOSED') {
    throw new DomainError('INVALID_TRANSITION', `Cannot open a question while ${status}`);
  }
  const q = questions.find((x) => x.position === position);
  if (!q) throw new DomainError('NO_MORE_QUESTIONS', `There is no question ${position}`);
  const t = openQuestion(q, now);
  return { ...t, event: { ...t.event, chosen: true } as GameEvent };
}

function openQuestion(q: QuestionRef, now: Date): Transition {
  const closeAt = computeCloseAt(now, q);
  return {
    patch: {
      status: 'QUESTION_OPEN',
      currentQuestionId: q.id,
      questionOpenedAt: now,
      questionCloseAt: closeAt,
      answerRevealed: false,
    },
    event: {
      type: 'QUESTION_OPENED',
      questionId: q.id,
      position: q.position,
      closeAt: closeAt.toISOString(),
    },
  };
}

export function closeQuestion(s: SessionState, now: Date): Transition {
  if (s.status !== 'QUESTION_OPEN' || !s.currentQuestionId) {
    throw new DomainError('NO_OPEN_QUESTION', 'No question is open');
  }
  const early = !s.questionCloseAt || now < s.questionCloseAt;
  return {
    patch: { status: 'QUESTION_CLOSED', questionCloseAt: early ? now : s.questionCloseAt },
    event: { type: 'QUESTION_CLOSED', questionId: s.currentQuestionId, early },
  };
}

/** Shows the correct answer; allowed once the question has closed (by the host or by time). */
export function revealAnswer(s: SessionState, now: Date): Transition {
  if (!s.currentQuestionId || effectiveStatus(s, now) !== 'QUESTION_CLOSED') {
    throw new DomainError('INVALID_TRANSITION', 'Close the question before revealing the answer');
  }
  if (s.answerRevealed) {
    throw new DomainError('INVALID_TRANSITION', 'The answer is already revealed');
  }
  return {
    patch: { answerRevealed: true },
    event: { type: 'ANSWER_REVEALED', questionId: s.currentQuestionId },
  };
}

/**
 * Cancels the current question after a disruption: it closes at once, and its answers stop
 * counting. The caller of this function marks the answers void and recomputes the scores.
 */
export function voidQuestion(s: SessionState, now: Date): Transition {
  const status = effectiveStatus(s, now);
  if (!s.currentQuestionId || (status !== 'QUESTION_OPEN' && status !== 'QUESTION_CLOSED')) {
    throw new DomainError('NO_OPEN_QUESTION', 'There is no current question to void');
  }
  const stillOpen = status === 'QUESTION_OPEN';
  return {
    patch: {
      status: 'QUESTION_CLOSED',
      questionCloseAt: stillOpen ? now : s.questionCloseAt,
      answerRevealed: false,
    },
    event: { type: 'QUESTION_VOIDED', questionId: s.currentQuestionId },
  };
}

export function pauseGame(s: SessionState, now: Date): Transition {
  const status = effectiveStatus(s, now);
  if (status === 'PAUSED' || status === 'ENDED') {
    throw new DomainError('INVALID_TRANSITION', `Cannot pause while ${status}`);
  }
  return {
    patch: { status: 'PAUSED', pausedAt: now, pausedFrom: status },
    event: { type: 'GAME_PAUSED' },
  };
}

/**
 * Ends the break. The clock kept running: a question whose time is not over is still open, and
 * one whose time ended during the break is closed.
 */
export function resumeGame(s: SessionState, now: Date): Transition {
  if (s.status !== 'PAUSED' || !s.pausedAt) {
    throw new DomainError('NOT_PAUSED', 'The game is not paused');
  }
  const pausedMs = Math.max(0, now.getTime() - s.pausedAt.getTime());
  return {
    patch: {
      status: s.pausedFrom ?? 'LOBBY',
      pausedAt: null,
      pausedFrom: null,
    },
    event: { type: 'GAME_RESUMED', pausedMs },
  };
}

export function endGame(s: SessionState, now: Date): Transition {
  if (s.status === 'ENDED') {
    throw new DomainError('INVALID_TRANSITION', 'The game has already ended');
  }
  return {
    patch: { status: 'ENDED', pausedAt: null, pausedFrom: null, endedAt: now },
    event: { type: 'GAME_ENDED' },
  };
}

/** A random 6-digit PIN that does not start with 0 (easier to say aloud). */
export function generatePin(random: () => number = Math.random): string {
  return String(100_000 + Math.floor(random() * 900_000));
}
