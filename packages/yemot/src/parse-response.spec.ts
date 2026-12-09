import { describe, expect, it } from 'vitest';
import { parseYemotResponse } from './parse-response';
import { renderPrompt } from './response';

describe('parseYemotResponse', () => {
  it('reverses renderPrompt for a read', () => {
    const text = renderPrompt(
      {
        speech: [
          { kind: 'text', text: 'הקישו' },
          { kind: 'number', value: 3 },
        ],
        action: { type: 'digits', base: 'ans', min: 1, max: 1, timeoutSec: 20, allowed: '123' },
      },
      'ans5',
    );
    expect(parseYemotResponse(text)).toEqual({
      speech: ['הקישו', '3'],
      read: { name: 'ans5', max: 1, min: 1, timeoutSec: 20, allowed: '123', record: null },
      hangup: false,
      continues: false,
    });
  });

  it('marks playback-only replies as continuing and hang-ups as final', () => {
    expect(parseYemotResponse('id_list_message=t-שלום').continues).toBe(true);
    expect(parseYemotResponse('id_list_message=t-ביי&go_to_folder=hangup')).toMatchObject({
      hangup: true,
      continues: false,
    });
  });
});
