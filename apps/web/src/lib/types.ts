import type { PartTheme, QuizMode } from '@klikerim/contracts';

export type GameStatus = 'LOBBY' | 'QUESTION_OPEN' | 'QUESTION_CLOSED' | 'PAUSED' | 'ENDED';

export interface QuestionView {
  id: string;
  position: number;
  text: string;
  options: string[];
  correctOption: number | null;
  timeLimitSec: number;
  practice?: boolean;
  /** Set on the first question of a part: its title and look. */
  part?: { title: string; theme: PartTheme } | null;
  /** In a game: the part this question is in (play order); first = it opens the part. */
  inPart?: { title: string; theme: PartTheme; number: number; first: boolean } | null;
}

/** The live state of one game, as the API's GET /api/games/:id and the 'game' socket event send it. */
export interface GameSnapshot {
  id: string;
  /** null until the admin approves the game: shown as ******. */
  pin: string | null;
  title: string;
  mode: QuizMode;
  status: GameStatus;
  /** In a break: what it interrupted, and since when. An open question's clock stands still. */
  pausedFrom?: GameStatus | null;
  pausedAt?: string | null;
  version: number;
  answerRevealed: boolean;
  approval: GameApproval;
  /** The game may be played until then (30 days from the admin's approval); null = no limit. */
  approvedUntil: string | null;
  /** Set on a trial game: when it ends by itself. */
  trialUntil?: string | null;
  quizId: string;
  questionCount: number;
  question: QuestionView | null;
  /** Where each part starts in this game's order (1-based positions). */
  parts?: { number: number; title: string; theme: PartTheme; position: number }[];
  /** The part divider the host put on the projector; until = when it leaves (null: until hidden). */
  partScreen?: {
    number: number;
    title: string;
    theme: PartTheme;
    position: number;
    until: string | null;
  } | null;
  /** The quiz's closing message, sent once the game has ended. */
  finalMessage?: string | null;
  questionOpenedAt: string | null;
  questionCloseAt: string | null;
  serverNow: string;
  answerCounts: Record<string, number>;
  answered: number;
  connectedCalls: number;
  participants: number;
  leaderboard: LeaderRow[];
  recentJoins: string[];
  /** Newest joins and answers (to the current question), newest first. */
  activity: { id: string; kind: 'join' | 'answer'; name: string; at: string }[];
  /** What the host put on the projector over the game. */
  screenBoard: 'NONE' | 'TOP10' | 'ALL';
  /** The projector's language. */
  screenLang?: 'he' | 'en';
  /** Everyone on the line during the game (not in the waiting room), in joining order. */
  players?: {
    participantId: string;
    name: string;
    score: number;
    hasRecording: boolean;
    /** Answered the current question; in a quiz, whether right (null: no answer or no right one). */
    answered: boolean;
    correct: boolean | null;
  }[];
  /** The quickest (right) answers to the current question, quickest first. */
  fastest: { participantId: string; name: string; ms: number }[];
  /** Everyone who joined, in order; filled only while the game waits in the lobby. */
  lobby: {
    participantId: string;
    name: string;
    /** False for a player the host added who has not called yet. */
    onCall: boolean;
    hasRecording: boolean;
    joinedAt: string;
  }[];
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
  /** Admin only: the users this number belongs to (on their list, or played in their games). */
  hosts?: { id: string; name: string; callerName: string | null }[];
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
  /** A trial game may be opened: until the admin approves the quiz. */
  canTry: boolean;
  updatedAt: string;
  /** Another host's quiz, seen by the admin: whose it is. */
  owner: string | null;
}

export interface QuizDetail {
  id: string;
  title: string;
  mode: QuizMode;
  finalMessage?: string | null;
  locked: boolean;
  canTry: boolean;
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
  approval: GameApproval;
  approvedUntil: string | null;
  trialUntil?: string | null;
  owner: string | null;
}

export interface QuestionResult extends QuestionView {
  counts: Record<string, number>;
  total: number;
  avgAnswerMs: number | null;
  voided: boolean;
}

export type HostAction =
  'OPEN_NEXT' | 'OPEN_AT' | 'CLOSE' | 'REVEAL' | 'VOID' | 'PAUSE' | 'RESUME' | 'END';

export type GameApproval = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface Me {
  email: string;
  name: string | null;
  isAdmin: boolean;
}

export interface AdminSummary {
  pendingUsers: number;
  pendingGames: number;
  total: number;
}

export interface AdminUser {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  isAdmin: boolean;
  status: 'PENDING' | 'ACTIVE' | 'BLOCKED';
  createdAt: string;
  quizzes: number;
  liveGames: number;
}

export interface AdminGame {
  id: string;
  title: string;
  mode: QuizMode;
  questionCount: number;
  owner: string;
  ownerEmail: string;
  status: GameStatus;
  approval: GameApproval;
  approvedUntil: string | null;
  expired: boolean;
  createdAt: string;
}
