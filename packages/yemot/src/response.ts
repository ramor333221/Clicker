import type { Prompt, Speech } from '@klikerim/domain';
import { EMPTY_VALUE } from './request';

/**
 * Builds the plain-text reply Yemot executes.
 *
 * Format used (check against Yemot's current API documentation before going live):
 *   id_list_message=t-<text>.n-<number>.        play, then call the API again
 *   read=<messages>=<name>,<14 settings>         play, then read keys into <name>
 *   go_to_folder=hangup                          end the call
 * Commands are joined with '&'. Message segments are joined with '.', each with a type
 * prefix: t- spoken text, n- number.
 */

export interface RenderOptions {
  /** Played when the waiting room re-checks with nothing new to say. */
  waitCue: string;
}

export const DEFAULT_RENDER_OPTIONS: RenderOptions = { waitCue: 'ממתינים' };

/** Characters the Yemot format reserves, plus anything that could break the reply. */
const RESERVED_CHARS = /[.,\-=&"'\r\n\t\\/|]/g;

export function sanitiseText(text: string): string {
  return text.replace(RESERVED_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

function segment(s: Speech): string | null {
  if (s.kind === 'number') {
    return Number.isFinite(s.value) ? `n-${Math.trunc(s.value)}` : null;
  }
  const t = sanitiseText(s.text);
  return t ? `t-${t}` : null;
}

export function renderSpeech(speech: Speech[]): string {
  return speech
    .map(segment)
    .filter((x): x is string => x !== null)
    .join('.');
}

interface ReadSettings {
  name: string;
  max: number;
  min: number;
  timeoutSec: number;
  allowed?: string;
}

/**
 * read settings, in order: name, re-enter if it exists, max digits, min digits, seconds to wait,
 * read-back mode, block '*', block '0', replace char, allowed digits, attempts, allow empty,
 * value when empty, block language change.
 */
function readCommand(messages: string, s: ReadSettings): string {
  const allowed = s.allowed ? s.allowed.split('').join('.') : '';
  const settings = [
    s.name,
    'no',
    String(s.max),
    String(s.min),
    String(s.timeoutSec),
    'No',
    'yes',
    'no',
    '',
    allowed,
    '1',
    'yes',
    EMPTY_VALUE,
    '',
  ];
  return `read=${messages}=${settings.join(',')}`;
}

/**
 * Renders a prompt. `inputName` is the unique value name for this step: Yemot skips a read
 * whose name already holds a value in the call, so every step gets a fresh one.
 */
export function renderPrompt(
  prompt: Prompt,
  inputName: string | null,
  options: RenderOptions = DEFAULT_RENDER_OPTIONS,
): string {
  const messages = renderSpeech(prompt.speech);
  const a = prompt.action;
  switch (a.type) {
    case 'hangup':
      return messages ? `id_list_message=${messages}&go_to_folder=hangup` : 'go_to_folder=hangup';
    case 'continue':
      return `id_list_message=${messages || renderSpeech([{ kind: 'text', text: options.waitCue }])}`;
    case 'digits':
    case 'wait': {
      if (!inputName) throw new Error(`${a.type} needs an input name`);
      const cue = messages || renderSpeech([{ kind: 'text', text: options.waitCue }]);
      return a.type === 'digits'
        ? readCommand(cue, {
            name: inputName,
            max: a.max,
            min: a.min,
            timeoutSec: a.timeoutSec,
            ...(a.allowed ? { allowed: a.allowed } : {}),
          })
        : readCommand(cue, { name: inputName, max: 1, min: 1, timeoutSec: a.seconds });
    }
  }
}

/** Reply used when the database is unreachable: a clear message instead of a silent line. */
export function renderTechnicalProblem(text: string): string {
  return `id_list_message=${renderSpeech([{ kind: 'text', text }])}&go_to_folder=hangup`;
}
