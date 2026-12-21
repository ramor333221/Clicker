import type { CreateQuizInput, GameAction } from '@klikerim/contracts';

/** Drives the host API as a logged-in host, the way the dashboard does. */
export class HostClient {
  private cookie = '';

  constructor(private readonly baseUrl: string) {}

  /** `ip` is sent as X-Forwarded-For, so tests can log in more often than the per-address limit. */
  async login(email: string, password: string, ip?: string): Promise<void> {
    const res = await fetch(`${this.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(ip ? { 'x-forwarded-for': ip } : {}) },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) throw new HostError(res.status, await res.text());
    const c = res.headers.getSetCookie().find((h) => h.startsWith('klk_session='));
    if (!c) throw new Error('Login returned no session cookie');
    this.cookie = c.split(';')[0]!;
  }

  createQuiz(quiz: CreateQuizInput): Promise<{ id: string }> {
    return this.send('POST', '/api/quizzes', quiz);
  }

  startGame(quizId: string, trial = false): Promise<{ id: string; pin: string; version: number }> {
    return this.send('POST', '/api/games', { quizId, trial });
  }

  act(
    gameId: string,
    action: GameAction,
  ): Promise<{ id: string; status: string; version: number }> {
    return this.send('POST', `/api/games/${gameId}/actions`, action);
  }

  state(gameId: string): Promise<GameSnapshot> {
    return this.send('GET', `/api/games/${gameId}`);
  }

  /** Any host API call, as the logged-in host. */
  request<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.send<T>(method, path, body);
  }

  /** The raw response of a host API call, for replies that are not JSON (audio). */
  raw(method: string, path: string): Promise<Response> {
    return fetch(`${this.baseUrl}${path}`, { method, headers: { cookie: this.cookie } });
  }

  private async send<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers: { cookie: this.cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    if (!res.ok) throw new HostError(res.status, text);
    return (text ? JSON.parse(text) : undefined) as T;
  }
}

export class HostError extends Error {
  constructor(
    readonly status: number,
    body: string,
  ) {
    super(`Host request failed: ${status} ${body}`);
  }
}

export interface GameSnapshot {
  id: string;
  pin: string;
  status: string;
  version: number;
  answerRevealed: boolean;
  question: { id: string; text: string; options: string[]; correctOption: number | null } | null;
  answerCounts: Record<string, number>;
  answered: number;
  connectedCalls: number;
  participants: number;
  leaderboard: {
    rank: number;
    participantId: string;
    name: string;
    score: number;
    hasRecording: boolean;
  }[];
  recentJoins: string[];
  lobby: {
    participantId: string;
    name: string;
    onCall: boolean;
    hasRecording: boolean;
    joinedAt: string;
  }[];
  activity: { id: string; kind: 'join' | 'answer'; name: string; at: string }[];
  fastest: { participantId: string; name: string; ms: number }[];
  screenBoard: 'NONE' | 'TOP10' | 'ALL';
}
