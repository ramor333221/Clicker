import { effectiveStatus, type GameView, type QuestionView } from '@klikerim/domain';
import type { Prisma, Question } from '@prisma/client';

type Db = Prisma.TransactionClient;

export function toQuestionView(q: Question): QuestionView {
  return {
    id: q.id,
    position: q.position,
    text: q.text,
    options: q.options as string[],
    correctOption: q.correctOption,
    timeLimitSec: q.timeLimitSec,
  };
}

/** Loads a game as the decision logic sees it, with timers applied at `now`. */
export async function loadGameView(db: Db, sessionId: string, now: Date): Promise<GameView | null> {
  const s = await db.gameSession.findUnique({
    where: { id: sessionId },
    include: { quiz: { select: { mode: true } } },
  });
  if (!s) return null;
  const q = s.currentQuestionId
    ? await db.question.findUnique({ where: { id: s.currentQuestionId } })
    : null;
  return {
    id: s.id,
    mode: s.quiz.mode,
    status: effectiveStatus(s, now),
    currentQuestion: q ? toQuestionView(q) : null,
    questionCloseAt: s.questionCloseAt,
  };
}
