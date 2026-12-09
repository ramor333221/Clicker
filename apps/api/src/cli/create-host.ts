/* eslint-disable no-console */
/**
 * Creates (or resets the password of) a dashboard host. There is no public sign-up.
 *
 *   pnpm --filter @klikerim/api host:create -- host@example.com
 * The password is read from HOST_PASSWORD, or asked for on the terminal.
 */
import { PrismaClient } from '@prisma/client';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { hashPassword, MIN_PASSWORD_LENGTH } from '../auth/password';

async function main(): Promise<void> {
  const rootEnv = resolve(__dirname, '../../../../.env');
  if (!process.env.DATABASE_URL && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const email = process.argv
    .slice(2)
    .find((a) => a.includes('@'))
    ?.trim()
    .toLowerCase();
  if (!email) throw new Error('Usage: host:create <email>');

  let password = process.env.HOST_PASSWORD;
  if (!password) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    password = await rl.question(`Password for ${email} (min ${MIN_PASSWORD_LENGTH} chars): `);
    rl.close();
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }

  const prisma = new PrismaClient();
  try {
    const passwordHash = await hashPassword(password);
    const host = await prisma.host.upsert({
      where: { email },
      update: { passwordHash },
      create: { email, passwordHash },
    });
    console.log(`Host ready: ${host.email}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
