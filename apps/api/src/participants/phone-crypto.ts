import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

/**
 * Phone-number privacy (ADR 0002): a keyed hash for look-ups and an AES-256-GCM copy
 * that only the host ever sees decrypted.
 */
export class PhoneCrypto {
  private readonly hashKey: Buffer;
  private readonly encKey: Buffer;

  constructor(hashKeyB64: string, encKeyB64: string) {
    this.hashKey = Buffer.from(hashKeyB64, 'base64');
    this.encKey = Buffer.from(encKeyB64, 'base64');
    if (this.hashKey.length !== 32 || this.encKey.length !== 32) {
      throw new Error('Phone keys must be 32 bytes');
    }
  }

  hash(phone: string): string {
    return createHmac('sha256', this.hashKey).update(phone).digest('base64url');
  }

  /** iv (12 bytes) | auth tag (16 bytes) | ciphertext, base64. */
  encrypt(phone: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encKey, iv);
    const ct = Buffer.concat([cipher.update(phone, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), ct]).toString('base64');
  }

  decrypt(blob: string): string {
    const buf = Buffer.from(blob, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', this.encKey, buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8');
  }
}
