#!/usr/bin/env node
/**
 * Saves a full copy of the Neon database to backups/ on this computer (needs Docker).
 *
 *   node infra/vercel/backup.mjs
 *
 * Restore a copy (replaces everything in the database; stop games first):
 *   docker run --rm -i postgres:17-alpine pg_restore --clean --if-exists --no-owner \
 *     -d "<NEON_DIRECT_URL>" < backups/klikerim-<time>.dump
 * Neon also keeps a short history of its own: Neon console > Branches > Restore.
 */
import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const configFile = resolve(root, '.env.vercel');
if (!existsSync(configFile)) throw new Error('.env.vercel not found');
const { NEON_DIRECT_URL } = parseEnv(readFileSync(configFile, 'utf8'));
if (!NEON_DIRECT_URL) throw new Error('NEON_DIRECT_URL is missing in .env.vercel');

const dir = resolve(root, 'backups');
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const file = resolve(dir, `klikerim-${stamp}.dump`);

// pg_dump 17 reads PostgreSQL 16 and 17. The URL goes in an environment variable, not the
// command line, so it does not show in the process list.
const child = spawn(
  'docker',
  [
    'run',
    '--rm',
    '-e',
    'DB_URL',
    'postgres:17-alpine',
    'sh',
    '-c',
    'pg_dump -Fc --no-owner "$DB_URL"',
  ],
  { env: { ...process.env, DB_URL: NEON_DIRECT_URL }, stdio: ['ignore', 'pipe', 'inherit'] },
);
child.stdout.pipe(createWriteStream(file));
child.on('close', (code) => {
  if (code !== 0) {
    console.error(`✗ Backup failed (pg_dump exit ${code})`);
    process.exit(1);
  }
  const kb = Math.round(statSync(file).size / 1024);
  console.log(`✓ Saved ${file} (${kb} KB)`);
});
