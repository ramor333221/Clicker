import type { QuizMode } from '@klikerim/contracts';

export type GameStatus = 'LOBBY' | 'QUESTION_OPEN' | 'QUESTION_CLOSED' | 'PAUSED' | 'ENDED';

export interface QuestionView {
  id: string;
  position: number;
  text: string;
  options: string[];
  correctOption: number | null;
  timeLimitSec: number;
}

/** The live state of one game, as the API's GET /api/games/:id and the 'game' socket event send it. */
export interface GameSnapshot {
  id: string;
  pin: string;
  title: string;
  mode: QuizMode;
  status: GameStatus;
  version: number;
  answerRevealed: boolean;
  questionCount: number;
  question: QuestionView | null;
  questionOpenedAt: string | null;
  questionCloseAt: string | null;
  serverNow: string;
  answerCounts: Record<string, number>;
  answered: number;
  connectedCalls: number;
  participants: number;
  leaderboard: LeaderRow[];
  recentJoins: string[];
}

export interface LeaderRow {
  rank: number;
  participantId: string;
  name: string;
  score: number;
  hasRecording: boolean;
}

export interface Caller {
  id: string;
  displayName: string | null;
  phone: string | null;
  hasRecording: boolean;
  /** Calls from this number are refused. */
  blocked: boolean;
  registeredAt: string | null;
  games: number;
  lastPlayedAt: string | null;
}

export interface Integrity {
  checkedAt: string;
  participants: number;
  ok: boolean;
  mismatches: {
    participantId: string;
    name: string;
    saved: { score: number; totalAnswerMs: number };
    answers: { score: number; totalAnswerMs: number };
    log: { score: number; totalAnswerMs: number };
  }[];
}

export interface QuizSummary {
  id: string;
  title: string;
  mode: QuizMode;
  questionCount: number;
  gameCount: number;
  updatedAt: string;
}

export interface QuizDetail {
  id: string;
  title: string;
  mode: QuizMode;
  locked: boolean;
  questions: QuestionView[];
}

export interface GameSummary {
  id: string;
  title: string;
  mode: QuizMode;
  pin: string | null;
  status: GameStatus;
  participants: number;
  createdAt: string;
  endedAt: string | null;
}

export interface QuestionResult extends QuestionView {
  counts: Record<string, number>;
  total: number;
  avgAnswerMs: number | null;
  voided: boolean;
}

export type HostAction =
  'OPEN_NEXT' | 'OPEN_AT' | 'CLOSE' | 'REVEAL' | 'VOID' | 'PAUSE' | 'RESUME' | 'END';
