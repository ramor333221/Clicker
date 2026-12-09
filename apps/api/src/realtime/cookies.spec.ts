import { describe, expect, it } from 'vitest';
import { readCookie } from './cookies';

describe('readCookie', () => {
  it('finds one cookie among several', () => {
    expect(readCookie('a=1; klk_session=abc.def; b=2', 'klk_session')).toBe('abc.def');
  });
  it('returns undefined when missing or malformed', () => {
    expect(readCookie(undefined, 'x')).toBeUndefined();
    expect(readCookie('x=%E0%A4%A', 'x')).toBeUndefined();
    expect(readCookie('xy=1', 'x')).toBeUndefined();
  });
});
