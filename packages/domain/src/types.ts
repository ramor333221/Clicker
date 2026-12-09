export type QuizMode = 'QUIZ' | 'POLL';

export type SessionStatus = 'LOBBY' | 'QUESTION_OPEN' | 'QUESTION_CLOSED' | 'PAUSED' | 'ENDED';

export type CallStep =
  'RECORD_NAME' | 'ENTER_PIN' | 'WAITING' | 'HEARING_QUESTION' | 'AWAITING_ANSWER' | 'FINISHED';

export interface QuestionView {
  id: string;
  position: number;
  text: string;
  /** Option labels in key order: key 1 is options[0]. Two to four entries. */
  options: string[];
  /** 1-based key of the correct option; null in a poll. */
  correctOption: number | null;
  timeLimitSec: number;
}

/** A game as the decision logic sees it, with timers already applied. */
export interface GameView {
  id: string;
  mode: QuizMode;
  /** Effective status at `now`: an open question past its close time reads as QUESTION_CLOSED. */
  status: SessionStatus;
  currentQuestion: QuestionView | null;
  questionCloseAt: Date | null;
}

export class DomainError extends Error {
  constructor(
    readonly code:
      | 'INVALID_TRANSITION'
      | 'NO_MORE_QUESTIONS'
      | 'NOT_PAUSED'
      | 'NO_OPEN_QUESTION'
      | 'INVALID_QUIZ',
    message: string,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
