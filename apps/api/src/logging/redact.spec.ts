import { describe, expect, it } from 'vitest';
import { stripQuery } from './redact';

describe('stripQuery', () => {
  it('removes the token and phone number from a Yemot URL', () => {
    const url = '/ivr/yemot?token=secret123&ApiPhone=0501234567&ApiCallId=abc';
    expect(stripQuery(url)).toBe('/ivr/yemot?[redacted]');
  });

  it('leaves a URL without a query unchanged', () => {
    expect(stripQuery('/health')).toBe('/health');
  });

  it('handles a missing URL', () => {
    expect(stripQuery(undefined)).toBe('');
  });
});
