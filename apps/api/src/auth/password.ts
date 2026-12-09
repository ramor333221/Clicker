import { hash, verify } from '@node-rs/argon2';
import { randomBytes } from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 10;

/** argon2id with the library defaults (19 MiB memory, 2 passes): OWASP's recommended minimum. */
export function hashPassword(password: string): Promise<string> {
  return hash(password);
}

// A real hash of a random secret, made once. Checking a login for an unknown email against it
// costs as much as a real check, so response time does not reveal which emails exist.
let dummyHash: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  dummyHash ??= hash(randomBytes(32).toString('hex'));
  return dummyHash;
}

export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
  try {
    const ok = await verify(stored ?? (await getDummyHash()), password);
    return stored !== null && ok;
  } catch {
    return false;
  }
}
