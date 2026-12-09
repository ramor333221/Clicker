import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password';

describe('passwords', () => {
  it('hashes with argon2id and verifies', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h.startsWith('$argon2id$')).toBe(true);
    await expect(verifyPassword(h, 'correct horse battery')).resolves.toBe(true);
    await expect(verifyPassword(h, 'wrong')).resolves.toBe(false);
  });

  it('rejects an unknown account after doing the same amount of work', async () => {
    const start = performance.now();
    await expect(verifyPassword(null, 'anything')).resolves.toBe(false);
    // A real argon2 verification takes milliseconds, unlike an instant rejection.
    expect(performance.now() - start).toBeGreaterThan(2);
  });
});
