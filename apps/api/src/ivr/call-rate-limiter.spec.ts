import { describe, expect, it } from 'vitest';
import { CallRateLimiter } from './call-rate-limiter';
import { allowList } from './yemot-token.guard';

describe('CallRateLimiter', () => {
  it('allows up to the limit in a window, then refuses, then allows again', () => {
    const l = new CallRateLimiter(3);
    expect([1, 2, 3, 4].map(() => l.allow('c', 1_000))).toEqual([true, true, true, false]);
    expect(l.allow('other', 1_000)).toBe(true);
    expect(l.allow('c', 11_001)).toBe(true);
  });
});

describe('allowList', () => {
  it('accepts single addresses and ranges, and rejects garbage', () => {
    const list = allowList('1.2.3.4, 10.0.0.0/8');
    expect(list.check('1.2.3.4')).toBe(true);
    expect(list.check('10.20.30.40')).toBe(true);
    expect(list.check('1.2.3.5')).toBe(false);
    expect(() => allowList('not-an-ip')).toThrow();
  });
});
