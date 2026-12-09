import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PhoneCrypto } from './phone-crypto';

const key = () => randomBytes(32).toString('base64');

describe('PhoneCrypto', () => {
  const c = new PhoneCrypto(key(), key());

  it('hashes the same number to the same value, without revealing it', () => {
    expect(c.hash('0501234567')).toBe(c.hash('0501234567'));
    expect(c.hash('0501234567')).not.toContain('0501234567');
    expect(c.hash('0501234568')).not.toBe(c.hash('0501234567'));
  });

  it('round-trips encryption with a fresh IV each time', () => {
    const a = c.encrypt('0501234567');
    expect(a).not.toBe(c.encrypt('0501234567'));
    expect(c.decrypt(a)).toBe('0501234567');
  });

  it('detects tampering', () => {
    const buf = Buffer.from(c.encrypt('0501234567'), 'base64');
    buf[buf.length - 1]! ^= 1;
    expect(() => c.decrypt(buf.toString('base64'))).toThrow();
  });

  it('rejects keys of the wrong length', () => {
    expect(() => new PhoneCrypto('c2hvcnQ=', key())).toThrow();
  });
});
