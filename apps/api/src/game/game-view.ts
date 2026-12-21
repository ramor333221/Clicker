import { effectiveStatus, type GameView, type QuestionView } from '@klikerim/domain';
import type { Prisma, Question } from '@prisma/client';
import { trialOver } from './trial';

type Db = Prisma.TransactionClient;

export function toQuestionView(q: Question): QuestionView {
  return {
    id: q.id,
    position: q.position,
    text: q.text,
    options: q.options as string[],
    correctOption: q.correctOption,
    timeLimitSec: q.timeLimitSec,
    practice: q.practice,
    part: q.partTitle ? { title: q.partTitle, theme: q.partTheme ?? 'violet' } : null,
  };
}

/**
 * The game's questions in the order they will be played: the host's order for this game when
 * set, otherwise the quiz's. `position` is the place in the game (1, 2, 3…), so every screen, the
 * phone flow and the history show the game's numbering. Questions missing from the host's order
 * (none, normally) follow in the quiz's order.
 */
export function inGameOrder(questions: Question[], order: readonly string[]): QuestionView[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  return [...questions]
    .sort(
      (a, b) =>
        (rank.get(a.id) ?? order.length + a.position) -
        (rank.get(b.id) ?? order.length + b.position),
    )
    .map((q, i) => ({ ...toQuestionView(q), position: i + 1 }))
    .map(withParts());
}

/** Gives each question, in play order, the part it falls in: the last part started at or before it. */
function withParts() {
  let current: QuestionView['inPart'] = null;
  let count = 0;
  return (q: QuestionView): QuestionView => {
    if (q.part) {
      count += 1;
      current = { ...q.part, number: count, first: true };
      return { ...q, inPart: current };
    }
    return { ...q, inPart: current ? { ...current, first: false } : null };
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
    ? inGameOrder(
        await db.question.findMany({ where: { quizId: s.quizId } }),
        s.questionOrder,
      ).find((x) => x.id === s.currentQuestionId)
    : null;
  return {
    id: s.id,
    mode: s.quiz.mode,
    status: trialOver(s, now) ? 'ENDED' : effectiveStatus(s, now),
    currentQuestion: q ?? null,
    questionOpenedAt: s.questionOpenedAt,
    questionCloseAt: s.questionCloseAt,
  };
}
