import type { Prompt, Sound, Speech } from '@klikerim/domain';
import { EMPTY_VALUE } from './request';

/**
 * Builds the plain-text reply Yemot executes.
 *
 * Format used (check against Yemot's current API documentation before going live):
 *   id_list_message=t-<text>.n-<number>.        play, then call the API again
 *   read=<messages>=<name>,<14 settings>         play, then read keys into <name>
 *   read=<messages>=<name>,no,record,<folder>,<file>,<6 settings>
 *                                                play, beep, record into <folder>/<file>.wav
 *   go_to_folder=hangup                          end the call
 * Commands are joined with '&'. Message segments are joined with '.', each with a type
 * prefix: t- spoken text, n- number, f- a sound file on the Yemot system (path without .wav).
 */

/** Where name recordings live on the Yemot system, unless configured otherwise. */
export const DEFAULT_RECORD_FOLDER = 'klikerim_names';

export interface RenderOptions {
  /** Played when the waiting room re-checks with nothing new to say. */
  waitCue: string;
  /** Folder on the Yemot system that keeps callers' recorded names. */
  recordFolder: string;
  /** Yemot paths of the tone files, or null to leave tones out (the default). */
  sounds: Record<Sound, string> | null;
}

/** Where infra/yemot/upload-tones.mjs puts the tone files. */
export const DEFAULT_SOUNDS: Record<Sound, string> = {
  question: 'klikerim_sounds/question',
  saved: 'klikerim_sounds/saved',
};

export const DEFAULT_RENDER_OPTIONS: RenderOptions = {
  waitCue: 'ממתינים',
  recordFolder: DEFAULT_RECORD_FOLDER,
  sounds: null,
};

/** The Yemot path of a caller's name recording. */
export function recordingPath(folder: string, file: string): string {
  return `${folder.replace(/^\/+|\/+$/g, '')}/${file}.wav`;
}

/**
 * record settings, after the value name: re-use an existing value (no), type "record", folder,
 * file name, confirmation menu after recording (no), keep the file if the caller hangs up (yes),
 * append to an existing file (no), minimum seconds, maximum seconds.
 */
function recordCommand(
  messages: string,
  name: string,
  folder: string,
  file: string,
  maxSec: number,
): string {
  const safe = (v: string) => v.replace(/[^A-Za-z0-9_/-]/g, '');
  const settings = [
    name,
    'no',
    'record',
    safe(folder),
    safe(file),
    'no',
    'yes',
    'no',
    '1',
    String(maxSec),
  ];
  return `read=${messages}=${settings.join(',')}`;
}

/** Characters the Yemot format reserves, plus anything that could break the reply. */
const RESERVED_CHARS = /[.,\-=&"'\r\n\t\\/|]/g;

export function sanitiseText(text: string): string {
  return text.replace(RESERVED_CHARS, ' ').replace(/\s+/g, ' ').trim();
}

function segment(s: Speech, sounds: RenderOptions['sounds']): string | null {
  if (s.kind === 'sound') {
    const path = sounds?.[s.sound];
    return path ? `f-${path.replace(/[^A-Za-z0-9_/]/g, '')}` : null;
  }
  if (s.kind === 'number') {
    return Number.isFinite(s.value) ? `n-${Math.trunc(s.value)}` : null;
  }
  const t = sanitiseText(s.text);
  return t ? `t-${t}` : null;
}

export function renderSpeech(speech: Speech[], sounds: RenderOptions['sounds'] = null): string {
  return speech
    .map((s) => segment(s, sounds))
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
  const messages = renderSpeech(prompt.speech, options.sounds);
  const a = prompt.action;
  switch (a.type) {
    case 'hangup':
      return messages ? `id_list_message=${messages}&go_to_folder=hangup` : 'go_to_folder=hangup';
    case 'continue':
      return `id_list_message=${messages || renderSpeech([{ kind: 'text', text: options.waitCue }])}`;
    case 'record': {
      if (!inputName) throw new Error('record needs an input name');
      const cue = messages || renderSpeech([{ kind: 'text', text: options.waitCue }]);
      return recordCommand(cue, inputName, options.recordFolder, a.file, a.maxSec);
    }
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
