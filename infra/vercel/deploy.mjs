#!/usr/bin/env node
/**
 * Deploys Klikerim to Vercel (API + dashboard) with a Neon database, from this computer.
 *
 *   node infra/vercel/deploy.mjs                    # migrate the database, deploy both apps
 *   node infra/vercel/deploy.mjs --host you@x.com   # also create (or reset) a dashboard host
 *
 * Settings come from .env.vercel in the repository root (never committed or uploaded):
 *   VERCEL_TOKEN        optional: from vercel.com > Account Settings > Tokens. Without it, the
 *                       login of `npx vercel login` on this computer is used.
 *   NEON_DATABASE_URL   Neon "pooled connection" string (host contains -pooler)
 *   NEON_DIRECT_URL     Neon direct connection string (pooling switched off)
 *   KLIKERIM_NAME       optional, project name prefix (default klikerim)
 *   DIAL_NUMBER         optional, the phone number shown on the projector
 *   DASHBOARD_DOMAIN    optional, a nicer free name for the dashboard, e.g. klikerim-app.vercel.app
 *   YEMOT_SYSTEM, YEMOT_PASSWORD   optional, to play callers' recorded names
 * Missing app secrets (YEMOT_TOKEN, JWT_SECRET, CRON_SECRET, phone keys) are generated once and saved there.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const configFile = resolve(root, '.env.vercel');
const API = 'https://api.vercel.com';

function fail(msg) {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
}
const step = (msg) => console.log(`\n▶ ${msg}`);

// ---------- settings ----------
if (!existsSync(configFile)) {
  fail(`Create ${configFile} with NEON_DATABASE_URL and NEON_DIRECT_URL first.`);
}
const cfg = parseEnv(readFileSync(configFile, 'utf8'));
for (const k of ['NEON_DATABASE_URL', 'NEON_DIRECT_URL']) {
  if (!cfg[k]) fail(`${k} is missing in .env.vercel`);
}
cfg.VERCEL_TOKEN ||= cliLogin();
if (!cfg.VERCEL_TOKEN) fail('Log in first with: npx vercel login (or set VERCEL_TOKEN)');

/** The token saved by `vercel login` on this computer, if any. */
function cliLogin() {
  const dirs = {
    win32: resolve(process.env.APPDATA ?? '', 'com.vercel.cli/Data'),
    darwin: resolve(homedir(), 'Library/Application Support/com.vercel.cli'),
  };
  const dir = dirs[process.platform] ?? resolve(homedir(), '.local/share/com.vercel.cli');
  try {
    return JSON.parse(readFileSync(resolve(dir, 'auth.json'), 'utf8')).token ?? '';
  } catch {
    return '';
  }
}
const generated = {
  YEMOT_TOKEN: () => randomBytes(24).toString('hex'),
  JWT_SECRET: () => randomBytes(48).toString('hex'),
  CRON_SECRET: () => randomBytes(32).toString('hex'),
  PHONE_HASH_KEY: () => randomBytes(32).toString('base64'),
  PHONE_ENC_KEY: () => randomBytes(32).toString('base64'),
};
for (const [k, make] of Object.entries(generated)) {
  if (!cfg[k]) {
    cfg[k] = make();
    appendFileSync(configFile, `\n${k}=${cfg[k]}`);
    console.log(`Generated ${k} and saved it in .env.vercel`);
  }
}
const name = cfg.KLIKERIM_NAME || 'klikerim';
const hostEmail = process.argv[process.argv.indexOf('--host') + 1];
const wantHost = process.argv.includes('--host');

/** Prisma through PgBouncer (Neon's pooler) needs pgbouncer=true; a few connections per function. */
function pooled(url) {
  const u = new URL(url);
  u.searchParams.set('pgbouncer', 'true');
  u.searchParams.set('connection_limit', '5');
  if (!u.searchParams.has('sslmode')) u.searchParams.set('sslmode', 'require');
  return u.toString();
}

// ---------- helpers ----------
/** Network errors (a slow filter, a dropped connection) get up to 5 tries. */
async function withRetry(f) {
  for (let i = 1; ; i++) {
    try {
      return await f();
    } catch (e) {
      if (i >= 5) throw e;
      console.log(`  network error (${e.cause?.code ?? e.message}), retrying…`);
      await new Promise((r) => setTimeout(r, 3_000 * i));
    }
  }
}

async function vercel(method, path, body) {
  const res = await withRetry(() =>
    fetch(`${API}${path}`, {
      method,
      headers: { authorization: `Bearer ${cfg.VERCEL_TOKEN}`, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok && res.status !== 404) {
    fail(`Vercel ${method} ${path}: ${res.status} ${json.error?.message ?? text}`);
  }
  return { status: res.status, json };
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (r.status !== 0) fail(`${cmd} ${args.join(' ')} failed`);
  return r;
}

async function ensureProject(projectName, rootDirectory, framework) {
  const settings = {
    rootDirectory,
    framework,
    nodeVersion: '22.x',
    sourceFilesOutsideRootDirectory: true,
  };
  let found = await vercel('GET', `/v9/projects/${projectName}`);
  if (found.status === 404) {
    // Creation takes only the basics; the rest is set right after.
    await vercel('POST', '/v11/projects', { name: projectName, rootDirectory, framework });
    found = await vercel('GET', `/v9/projects/${projectName}`);
  }
  return (await vercel('PATCH', `/v9/projects/${found.json.id}`, settings)).json;
}

async function setEnv(projectId, vars) {
  const list = Object.entries(vars)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([key, value]) => ({ key, value, type: 'encrypted', target: ['production', 'preview'] }));
  await vercel('POST', `/v10/projects/${projectId}/env?upsert=true`, list);
}

/** Deploys the repository to a project (its root directory is set on the project). */
function deploy(projectId, orgId) {
  const r = spawnSync(
    'npx',
    ['--yes', 'vercel@latest', 'deploy', '--prod', '--yes', '--token', cfg.VERCEL_TOKEN],
    {
      cwd: root,
      shell: process.platform === 'win32',
      stdio: 'inherit',
      env: { ...process.env, VERCEL_ORG_ID: orgId, VERCEL_PROJECT_ID: projectId },
    },
  );
  if (r.status !== 0) fail('vercel deploy failed (see the output above)');
}

/** The project's stable https address, e.g. https://klikerim-api.vercel.app */
async function productionUrl(projectId) {
  const { json } = await vercel('GET', `/v9/projects/${projectId}/domains`);
  const domains = (json.domains ?? []).map((d) => d.name);
  const best = domains.find((d) => !d.includes('-git-')) ?? domains[0];
  if (!best) fail('The project has no domain yet');
  return `https://${best}`;
}

// ---------- run ----------
const user = (await vercel('GET', '/v2/user')).json.user;
if (!user) fail('VERCEL_TOKEN was not accepted');
console.log(`Vercel account: ${user.username}`);

step('Database: applying migrations on Neon');
run(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], {
  cwd: resolve(root, 'apps/api'),
  env: { ...process.env, DATABASE_URL: cfg.NEON_DIRECT_URL },
});

if (wantHost) {
  if (!hostEmail || !hostEmail.includes('@')) fail('Usage: --host you@example.com');
  step(`Dashboard host ${hostEmail}: type a password (at least 10 characters)`);
  run(process.execPath, ['dist/cli/create-host.js', hostEmail, '--admin'], {
    cwd: resolve(root, 'apps/api'),
    env: { ...process.env, DATABASE_URL: cfg.NEON_DIRECT_URL },
  });
}

step('Vercel projects');
const apiProject = await ensureProject(`${name}-api`, 'apps/api', null);
const webProject = await ensureProject(`${name}-web`, 'apps/web', 'nextjs');

const apiEnv = (webOrigin) => ({
  RUNTIME: 'serverless',
  NODE_ENV: 'production',
  LOG_LEVEL: 'info',
  DATABASE_URL: pooled(cfg.NEON_DATABASE_URL),
  WEB_ORIGIN: webOrigin,
  YEMOT_TOKEN: cfg.YEMOT_TOKEN,
  JWT_SECRET: cfg.JWT_SECRET,
  // Vercel's daily cron sends it to /internal/cleanup (games are deleted 30 days after they end).
  CRON_SECRET: cfg.CRON_SECRET,
  PHONE_HASH_KEY: cfg.PHONE_HASH_KEY,
  PHONE_ENC_KEY: cfg.PHONE_ENC_KEY,
  YEMOT_SYSTEM: cfg.YEMOT_SYSTEM,
  YEMOT_PASSWORD: cfg.YEMOT_PASSWORD,
  // Shown on the projector; read by the dashboard at runtime.
  DIAL_NUMBER: cfg.DIAL_NUMBER,
  // Phone tones (infra/yemot/upload-tones.mjs uploads the files first).
  YEMOT_TONES: cfg.YEMOT_TONES || 'off',
  // Optional: "log in with Google" (docs/vercel.md).
  GOOGLE_CLIENT_ID: cfg.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: cfg.GOOGLE_CLIENT_SECRET,
  // Optional: email to the admin when someone signs up or asks to open a game.
  RESEND_API_KEY: cfg.RESEND_API_KEY,
  ADMIN_NOTIFY_EMAIL:
    cfg.ADMIN_NOTIFY_EMAIL || (cfg.RESEND_API_KEY ? cfg.DASHBOARD_EMAIL : undefined),
});

step('Deploying the API');
const firstOrigin = cfg.DASHBOARD_DOMAIN
  ? `https://${cfg.DASHBOARD_DOMAIN}`
  : cfg.WEB_ORIGIN_CACHE || `https://${name}-web.vercel.app`;
await setEnv(apiProject.id, apiEnv(firstOrigin));
deploy(apiProject.id, user.id);
const apiUrl = await productionUrl(apiProject.id);
const ready = await fetch(`${apiUrl}/ready`)
  .then((r) => r.json())
  .catch((e) => ({ error: String(e) }));
console.log(`API ${apiUrl}/ready -> ${JSON.stringify(ready)}`);

step('Deploying the dashboard');
await setEnv(webProject.id, {
  API_URL: apiUrl,
  NEXT_PUBLIC_LIVE_MODE: 'poll',
  NEXT_PUBLIC_DIAL_NUMBER: cfg.DIAL_NUMBER,
});
deploy(webProject.id, user.id);
if (cfg.DASHBOARD_DOMAIN) {
  // Adds the chosen name to the dashboard project unless it is already there.
  const { json } = await vercel('GET', `/v9/projects/${webProject.id}/domains`);
  if (!(json.domains ?? []).some((d) => d.name === cfg.DASHBOARD_DOMAIN)) {
    await vercel('POST', `/v10/projects/${webProject.id}/domains`, { name: cfg.DASHBOARD_DOMAIN });
  }
}
const webUrl = cfg.DASHBOARD_DOMAIN
  ? `https://${cfg.DASHBOARD_DOMAIN}`
  : await productionUrl(webProject.id);

if (webUrl !== firstOrigin) {
  step('The dashboard got another address: updating the API and deploying it again');
  if (!cfg.DASHBOARD_DOMAIN) appendFileSync(configFile, `\nWEB_ORIGIN_CACHE=${webUrl}`);
  await setEnv(apiProject.id, apiEnv(webUrl));
  deploy(apiProject.id, user.id);
}

console.log(`
✓ Done.

Dashboard:  ${webUrl}
API check:  ${apiUrl}/ready

Yemot extension settings (ext.ini of the extension callers reach):
  type=api
  api_link=${apiUrl}/ivr/yemot?token=${cfg.YEMOT_TOKEN}
  api_hangup_send=yes
`);
