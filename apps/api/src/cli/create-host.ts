/* eslint-disable no-console */
/**
 * Creates (or resets the password of) a dashboard host, active at once. People can also sign up
 * on the dashboard; the admin then approves them there.
 *
 *   pnpm --filter @klikerim/api host:create -- host@example.com [--admin] [--name admin] [--phone 0501234567]
 * The password is read from HOST_PASSWORD, or asked for on the terminal. --admin makes the account
 * the admin (approves accounts and games, sees everything).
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
  if (!email) throw new Error('Usage: host:create <email> [--admin]');
  const admin = process.argv.includes('--admin');
  const phoneAt = process.argv.indexOf('--phone');
  const phone =
    phoneAt > 0 ? process.argv[phoneAt + 1]?.replace(/[^0-9+-]/g, '') || null : undefined;

  const nameAt = process.argv.indexOf('--name');
  const name = nameAt > 0 ? process.argv[nameAt + 1]?.trim() || undefined : undefined;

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
      update: {
        passwordHash,
        status: 'ACTIVE',
        ...(admin ? { role: 'ADMIN' as const } : {}),
        ...(phone !== undefined ? { phone } : {}),
        ...(name !== undefined ? { name } : {}),
      },
      create: {
        email,
        passwordHash,
        status: 'ACTIVE',
        role: admin ? 'ADMIN' : 'HOST',
        phone: phone ?? null,
        name: name ?? null,
      },
    });
    console.log(`Host ready: ${host.email}${host.role === 'ADMIN' ? ' (admin)' : ''}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
