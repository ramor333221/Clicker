import { prompts as he } from '@klikerim/domain';

/** What a caller hears for a question, as the phone menu reads it (see packages/domain). */
export function callerPreview(position: number, text: string, options: string[]): string[] {
  const lines = [`${he.question} ${position}. ${text || '…'}`];
  options.forEach((label, i) => {
    lines.push(`${he.forAnswer} ${label || '…'}, ${he.press} ${i + 1}.`);
  });
  return lines;
}
