import { decideNext, prompts as he, type Prompt } from '@klikerim/domain';
import { describe, expect, it } from 'vitest';
import { parseYemotResponse } from './parse-response';
import {
  DEFAULT_RENDER_OPTIONS,
  DEFAULT_SOUNDS,
  recordingPath,
  renderPrompt,
  renderSpeech,
  renderTechnicalProblem,
  sanitiseText,
} from './response';

/** Every reply must be key=value commands joined by '&', with nothing that breaks the format. */
function assertValidCommandString(s: string): void {
  expect(s).not.toMatch(/[\r\n]/);
  for (const cmd of s.split('&')) {
    expect(cmd).toMatch(/^(id_list_message|read|go_to_folder)=/);
  }
}

describe('renderPrompt (contract)', () => {
  it('renders a PIN request as a read command with 14 settings', () => {
    const p: Prompt = {
      speech: [{ kind: 'text', text: he.enterPin }],
      action: { type: 'digits', base: 'pin', min: 6, max: 6, timeoutSec: 15 },
    };
    const out = renderPrompt(p, 'pin1');
    expect(out).toBe(`read=t-${he.enterPin}=pin1,no,6,6,15,No,yes,no,,,1,yes,TIMEOUT,`);
    assertValidCommandString(out);
  });

  it('limits an answer to the keys of the options', () => {
    const p: Prompt = {
      speech: [{ kind: 'text', text: he.pressNow }],
      action: { type: 'digits', base: 'ans', min: 1, max: 1, timeoutSec: 20, allowed: '123' },
    };
    expect(renderPrompt(p, 'ans4')).toBe(
      `read=t-${he.pressNow}=ans4,no,1,1,20,No,yes,no,,1.2.3,1,yes,TIMEOUT,`,
    );
  });

  it('plays a question and returns to the API after playback', () => {
    const p: Prompt = {
      speech: [
        { kind: 'text', text: 'שאלה' },
        { kind: 'number', value: 2 },
        { kind: 'text', text: 'מה הבירה?' },
      ],
      action: { type: 'continue' },
    };
    expect(renderPrompt(p, null)).toBe('id_list_message=t-שאלה.n-2.t-מה הבירה?');
  });

  it('uses the wait cue for a silent waiting-room re-check', () => {
    const p: Prompt = { speech: [], action: { type: 'wait', base: 'w', seconds: 4 } };
    expect(renderPrompt(p, 'w9', { ...DEFAULT_RENDER_OPTIONS, waitCue: 'רגע' })).toBe(
      'read=t-רגע=w9,no,1,1,4,No,yes,no,,,1,yes,TIMEOUT,',
    );
  });

  it('asks for a name, then records it into the names folder', () => {
    const p: Prompt = {
      speech: [{ kind: 'text', text: he.sayName }],
      action: { type: 'record', base: 'name', file: 'abc123', maxSec: 3 },
    };
    const out = renderPrompt(p, 'name1', { ...DEFAULT_RENDER_OPTIONS, recordFolder: 'names/x' });
    expect(out).toBe(`read=t-${he.sayName}=name1,no,record,names/x,abc123,no,yes,no,1,3`);
    expect(parseYemotResponse(out).read).toMatchObject({
      name: 'name1',
      record: { folder: 'names/x', file: 'abc123', maxSec: 3 },
    });
  });

  it('keeps file and folder names to safe characters', () => {
    const p: Prompt = {
      speech: [],
      action: { type: 'record', base: 'name', file: 'a.b,c&d', maxSec: 3 },
    };
    expect(renderPrompt(p, 'name1')).toContain(',record,klikerim_names,abcd,');
  });

  it('builds the path of a recording', () => {
    expect(recordingPath('/klikerim_names/', 'abc')).toBe('klikerim_names/abc.wav');
  });

  it('speaks, then hangs up', () => {
    const p: Prompt = { speech: [{ kind: 'text', text: he.goodbye }], action: { type: 'hangup' } };
    expect(renderPrompt(p, null)).toBe(`id_list_message=t-${he.goodbye}&go_to_folder=hangup`);
  });

  it('needs an input name for a read', () => {
    const p: Prompt = { speech: [], action: { type: 'wait', base: 'w', seconds: 4 } };
    expect(() => renderPrompt(p, null)).toThrow();
  });

  it('cannot be broken by host-written question text', () => {
    const p: Prompt = {
      speech: [{ kind: 'text', text: 'a.b,c-d=e&go_to_folder=hangup\nx' }],
      action: { type: 'continue' },
    };
    const out = renderPrompt(p, null);
    expect(out).toBe('id_list_message=t-a b c d e go_to_folder hangup x');
    assertValidCommandString(out);
  });

  it('renders every prompt the call flow can produce for a new caller', () => {
    const d = decideNext({
      now: new Date(),
      call: null,
      game: null,
      rejoining: false,
      input: undefined,
      me: { answeredCurrent: false, heardCurrentAt: null, standing: null },
    });
    assertValidCommandString(renderPrompt(d.prompt, 'pin1'));
  });
});

describe('text helpers', () => {
  it('drops empty segments and whole-number-formats numbers', () => {
    expect(
      renderSpeech([
        { kind: 'text', text: ' ... ' },
        { kind: 'number', value: 840.7 },
      ]),
    ).toBe('n-840');
  });

  it('collapses whitespace', () => {
    expect(sanitiseText('  שלום\t\tעולם  ')).toBe('שלום עולם');
  });

  it('renders the technical-problem reply', () => {
    expect(renderTechnicalProblem(he.technicalProblem)).toBe(
      `id_list_message=t-${he.technicalProblem}&go_to_folder=hangup`,
    );
  });

  it('plays tone files only where tones are switched on', () => {
    const p: Prompt = {
      speech: [
        { kind: 'sound', sound: 'question' },
        { kind: 'text', text: 'שאלה' },
      ],
      action: { type: 'continue' },
    };
    expect(renderPrompt(p, null)).toBe('id_list_message=t-שאלה');
    expect(renderPrompt(p, null, { ...DEFAULT_RENDER_OPTIONS, sounds: DEFAULT_SOUNDS })).toBe(
      'id_list_message=f-klikerim_sounds/question.t-שאלה',
    );
  });
});
