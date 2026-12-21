/** How often a caller in the waiting room re-checks the game, in seconds. */
export const WAIT_POLL_SEC = 4;

/** Network allowance after a caller's own deadline before a keypress counts as late. */
export const ANSWER_GRACE_MS = 1_500;

/**
 * When a question closes for everyone. The question is shown on the screen and not read on the
 * phone, so every caller's clock starts when it opens: open time + time limit + network grace.
 */
export function computeCloseAt(openedAt: Date, q: { timeLimitSec: number }): Date {
  return new Date(openedAt.getTime() + q.timeLimitSec * 1_000 + ANSWER_GRACE_MS);
}
