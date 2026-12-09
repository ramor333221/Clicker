/** How often a caller in the waiting room re-checks the game, in seconds. */
export const WAIT_POLL_SEC = 4;

/** Network allowance after a caller's own deadline before a keypress counts as late. */
export const ANSWER_GRACE_MS = 1_500;

/** Extra time after the last possible caller deadline before the question closes for everyone. */
export const CLOSE_MARGIN_MS = 5_000;

/** Rough Hebrew text-to-speech duration for a number of characters: lead-in plus ~80 ms each. */
export function estimateSpeechMs(chars: number): number {
  return 1_000 + 80 * chars;
}

/** Text a caller hears when a question opens: the question, then each option with its key. */
export function questionSpeechLength(q: { text: string; options: readonly string[] }): number {
  return q.text.length + q.options.reduce((n, o) => n + o.length + 12, 0);
}

/**
 * When a question closes for everyone: open time + audio length + longest waiting-room delay
 * + time limit + margin. Each caller's own deadline (heard_at + limit) falls before this.
 */
export function computeCloseAt(
  openedAt: Date,
  q: { text: string; options: readonly string[]; timeLimitSec: number },
): Date {
  const audioMs = estimateSpeechMs(questionSpeechLength(q));
  const ms = audioMs + WAIT_POLL_SEC * 1_000 + q.timeLimitSec * 1_000 + CLOSE_MARGIN_MS;
  return new Date(openedAt.getTime() + ms);
}
