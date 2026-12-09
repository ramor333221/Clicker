/* eslint-disable no-console */
/**
 * Moves every stored phone number to new phone keys: decrypts with the current keys, then
 * hashes and encrypts again with the new ones, in one transaction. Covers callers and blocked
 * numbers; recent wrong-PIN records only hold a hash, so they are cleared.
 *
 * Stop the API first (or the line takes calls with keys that no longer match), then:
 *   NEW_PHONE_HASH_KEY=... NEW_PHONE_ENC_KEY=... pnpm --filter @klikerim/api phone-keys:rotate
 * and put the new keys in .env as PHONE_HASH_KEY and PHONE_ENC_KEY before starting it again.
 * The current keys are read from PHONE_HASH_KEY and PHONE_ENC_KEY.
 */
import { PrismaClient } from '@prisma/client';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PhoneCrypto } from '../participants/phone-crypto';
import { rotatePhoneKeys } from '../participants/rotate-phone-keys';

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

async function main(): Promise<void> {
  const rootEnv = resolve(__dirname, '../../../../.env');
  if (!process.env.DATABASE_URL && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const oldKeys = new PhoneCrypto(need('PHONE_HASH_KEY'), need('PHONE_ENC_KEY'));
  const newKeys = new PhoneCrypto(need('NEW_PHONE_HASH_KEY'), need('NEW_PHONE_ENC_KEY'));
  if (need('NEW_PHONE_HASH_KEY') === need('PHONE_HASH_KEY')) {
    throw new Error('The new hash key is the same as the current one');
  }

  const prisma = new PrismaClient();
  try {
    const counts = await rotatePhoneKeys(prisma, oldKeys, newKeys);
    console.log(
      `Re-keyed ${counts.participants} callers and ${counts.blocked} blocked numbers. ` +
        'Now set PHONE_HASH_KEY and PHONE_ENC_KEY in .env to the new keys and start the API.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
