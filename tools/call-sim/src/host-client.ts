import type { CreateQuizInput, GameAction } from '@klikerim/contracts';

/** Drives the stage-2 dev host endpoints. */
export class DevHostClient {
  constructor(private readonly baseUrl: string) {}

  createQuiz(quiz: CreateQuizInput): Promise<{ id: string }> {
    return this.post('/api/dev/quizzes', quiz);
  }

  startGame(quizId: string): Promise<{ id: string; pin: string; version: number }> {
    return this.post('/api/dev/games', { quizId });
  }

  act(
    gameId: string,
    action: GameAction,
  ): Promise<{ id: string; status: string; version: number }> {
    return this.post(`/api/dev/games/${gameId}/actions`, action);
  }

  async state(gameId: string): Promise<GameSnapshot> {
    const res = await fetch(`${this.baseUrl}/api/dev/games/${gameId}`);
    if (!res.ok) throw new Error(`state failed: ${res.status} ${await res.text()}`);
    return (await res.json()) as GameSnapshot;
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new HostError(res.status, text);
    return JSON.parse(text) as T;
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
  question: { id: string; text: string; options: string[] } | null;
  answerCounts: Record<string, number>;
  connectedCalls: number;
  leaderboard: { rank: number; participantId: string; name: string | null; score: number }[];
}
