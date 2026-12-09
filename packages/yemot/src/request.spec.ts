import { describe, expect, it } from 'vitest';
import fixtures from '../fixtures/requests.json';
import { normalisePhone, parseYemotRequest, YemotRequestError } from './request';

describe('parseYemotRequest (contract)', () => {
  it('reads the call identifiers on the first step', () => {
    const r = parseYemotRequest(fixtures.firstStep);
    expect(r).toEqual({
      callId: '8b1f3c2e5d7a4f60',
      phone: '0501234567',
      dialled: '0791234567',
      hangup: false,
      values: {},
    });
  });

  it('collects values by the names we gave them, never the token', () => {
    const r = parseYemotRequest(fixtures.pinEntered);
    expect(r.values).toEqual({ pin1: '482913' });
    expect(JSON.stringify(r)).not.toContain('fixture-token');
  });

  it('reads a timeout as empty input', () => {
    expect(parseYemotRequest(fixtures.waitTimeout).values).toEqual({ pin1: '482913', w2: '' });
  });

  it('gives a hidden number as null', () => {
    expect(parseYemotRequest(fixtures.hiddenNumber).phone).toBeNull();
  });

  it('recognises the hang-up request', () => {
    expect(parseYemotRequest(fixtures.hangup).hangup).toBe(true);
  });

  it('rejects a request without a call ID', () => {
    expect(() => parseYemotRequest({ ApiPhone: '0501234567' })).toThrow(YemotRequestError);
  });

  it('uses the last value when a parameter repeats', () => {
    expect(parseYemotRequest({ ApiCallId: 'x', ans3: ['1', '2'] }).values.ans3).toBe('2');
  });

  it('ignores parameter names that could not have come from our read commands', () => {
    expect(parseYemotRequest({ ApiCallId: 'x', 'bad name': '1', __proto__x: '2' }).values).toEqual(
      {},
    );
  });
});

describe('normalisePhone', () => {
  it.each([
    ['0501234567', '0501234567'],
    ['972501234567', '0501234567'],
    ['+972-50-123-4567', '0501234567'],
    ['021234567', '021234567'],
    ['', null],
    ['Anonymous', null],
    ['12', null],
  ])('%s -> %s', (raw, expected) => {
    expect(normalisePhone(raw)).toBe(expected);
  });
});
