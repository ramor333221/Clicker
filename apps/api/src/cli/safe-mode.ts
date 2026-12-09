/* eslint-disable no-console */
/**
 * Switches safe mode from the server, for when the dashboard cannot be reached or a host account
 * is suspected. Safe mode closes the phone line and makes the dashboard read-only.
 *
 *   pnpm --filter @klikerim/api safe-mode on|off|status
 * The API sees the change within 2 seconds; no restart is needed.
 */
import { PrismaClient } from '@prisma/client';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

async function main(): Promise<void> {
  const rootEnv = resolve(__dirname, '../../../../.env');
  if (!process.env.DATABASE_URL && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

  const arg = process.argv.slice(2).find((a) => ['on', 'off', 'status'].includes(a));
  if (!arg) throw new Error('Usage: safe-mode on|off|status');

  const prisma = new PrismaClient();
  try {
    if (arg !== 'status') {
      const on = arg === 'on';
      await prisma.$transaction([
        prisma.systemSettings.upsert({
          where: { id: 1 },
          update: { safeMode: on },
          create: { id: 1, safeMode: on },
        }),
        prisma.domainEvent.create({
          data: { type: on ? 'SAFE_MODE_ON' : 'SAFE_MODE_OFF', payload: { source: 'cli' } },
        }),
      ]);
    }
    const s = await prisma.systemSettings.findUnique({ where: { id: 1 } });
    console.log(`Safe mode is ${s?.safeMode ? 'ON: the line is closed' : 'off'}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
