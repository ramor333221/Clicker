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
  /** A practice round (a quiz's first question): right or wrong is told, no points. */
  practice?: boolean;
  /** Set on the first question of a part: its title and look (one of the contracts' PART_THEMES). */
  part?: { title: string; theme: string } | null;
  /**
   * In a game: the part this question belongs to, in play order. number is 1-based; first is true
   * on the question that opens the part (the projector shows its divider then).
   */
  inPart?: { title: string; theme: string; number: number; first: boolean } | null;
}

/** A game as the decision logic sees it, with timers already applied. */
export interface GameView {
  id: string;
  mode: QuizMode;
  /** Effective status at `now`: an open question past its close time reads as QUESTION_CLOSED. */
  status: SessionStatus;
  currentQuestion: QuestionView | null;
  /** When the current question appeared on the screen: every caller's clock starts here. */
  questionOpenedAt: Date | null;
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
