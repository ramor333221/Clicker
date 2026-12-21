import { prompts as he } from '@klikerim/domain';

/** What a caller hears for a question, as the phone menu reads it (see packages/domain). */
/**
 * The question and answers are shown on the screen only; the phone plays a tone and asks for the
 * key. `keys` is how many answers there are.
 */
export function callerPreview(keys: number, practice = false): string[] {
  const lines = [
    '🔔 צליל קצר',
    ...(practice ? [`${he.practiceQuestion}.`] : []),
    `${he.pressNow}.`,
  ];
  lines.push(`(מקשים 1–${keys}. אפשר להקיש מיד כשהשאלה מופיעה על המסך)`);
  return lines;
}
