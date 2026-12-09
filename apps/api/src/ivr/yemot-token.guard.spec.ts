import { describe, expect, it } from 'vitest';
import { allowList, allows } from './yemot-token.guard';

describe('Yemot address allowlist', () => {
  const list = allowList('1.2.3.4, 10.20.0.0/16 ,2001:db8::/32');

  it('lets in listed addresses and ranges, also seen through IPv6', () => {
    expect(allows(list, '1.2.3.4')).toBe(true);
    expect(allows(list, '10.20.99.1')).toBe(true);
    expect(allows(list, '::ffff:1.2.3.4')).toBe(true);
    expect(allows(list, '2001:db8::7')).toBe(true);
  });

  it('keeps out every other address, and an empty one', () => {
    expect(allows(list, '1.2.3.5')).toBe(false);
    expect(allows(list, '10.21.0.1')).toBe(false);
    expect(allows(list, '')).toBe(false);
  });

  it('refuses a malformed entry at startup', () => {
    expect(() => allowList('1.2.3.4, yemot.co.il')).toThrow(/not an address/);
  });
});
