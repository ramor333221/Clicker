# Klikerim

Live quizzes and polls from any phone, including kosher keypad-only phones. Callers dial a
number and press 1–4; the host runs the game from a web dashboard shown on a projector.

> Status: **Stage 4 of 5 – scoring and registration**: callers record their name on the first
> call and are recognised by number after that; the host names callers, plays their recordings,
> deletes them on request, resumes a game from any question and checks every score.

## Architecture

```
Callers ──dial──▶ Yemot HaMashiach (IVR) ──HTTPS + token──▶ Caddy ─┬─▶ API (NestJS) ──▶ PostgreSQL 16
Host browser ─────────────────────────────HTTPS / WSS─────────────┘    Web (Next.js)
```

- **Stateless API.** Every call step is one HTTP request; PostgreSQL holds all state, so a crash
  or redeploy between two keypresses goes unnoticed.
- **Idempotent answers.** A unique key on `(session, question, participant)` makes retries no-ops.
- **Timers are data.** Deadlines are computed from saved timestamps, never from in-memory timers.

## Repository layout

```
apps/api      NestJS API: IVR webhook, game logic, realtime, auth, health
apps/web      Next.js dashboard and projector view (Hebrew, right-to-left)
packages/domain     pure game state machine, scoring and phone-menu logic (no framework)
packages/yemot      typed parser and builder for the Yemot API text format
packages/contracts  zod schemas shared by API and dashboard
tools/call-sim      fake phone for tests, demos and load tests
infra/        production Compose file, Caddyfile, systemd unit
docs/adr/     architecture decision records
```

## Local development

Requirements: Node 22, pnpm 9 (`corepack enable pnpm`), Docker.

```bash
cp .env.example .env              # then fill in the secrets
pnpm install
docker compose up -d postgres     # database only, on localhost:5433
pnpm --filter @klikerim/api prisma:deploy
HOST_PASSWORD='…' pnpm --filter @klikerim/api host:create you@example.com --admin   # the admin login
pnpm dev                          # API on :3001, dashboard on :3000
```

Open http://localhost:3000, log in, write a quiz and press **הפעלה** (start). The control screen
has a **מסך להקרנה** (projector) button that opens the big-screen view in a new tab. Set
`NEXT_PUBLIC_DIAL_NUMBER` to show callers the number to dial.

`host:create` runs the built API (`pnpm --filter @klikerim/api build` first). Without
`HOST_PASSWORD` it asks for the password; running it again for the same email changes it.

**Accounts and approvals.** The `--admin` account manages everything. Others join from the
**הרשמה** (sign-up) link on the login page, or the admin adds them on the **ניהול** page. A new
sign-up waits until the admin approves it. Every game a non-admin opens also waits: until the admin
approves it, callers cannot join with its PIN and it cannot be run. An approval lasts 30 days and
can be renewed. Within those 30 days the host can open the same quiz again (to start over after a
problem) without waiting: the new game gets the same end date. The admin sees and runs every host's quizzes, games and callers, can block or
delete accounts (blocking ends their running games at once), and is the only one who can switch
safe mode. A badge on **ניהול** counts what waits. With `RESEND_API_KEY` and `ADMIN_NOTIFY_EMAIL`
set, the admin also gets an email for each request ([Resend](https://resend.com), free tier).

Whole stack in containers: `docker compose up --build`, then open http://localhost:8080.

## Callers, names and recovery tools

- **First call:** a caller is asked to say their name after the tone (3 seconds), then for the PIN.
  Saying nothing is fine; the caller joins anyway. Later calls from the same number skip this.
  Hidden numbers play as a guest and are never recorded.
- **מתקשרים (Callers) page:** type the name shown on the leaderboard (otherwise the number is
  shown), play a recorded name, or delete a caller on request. Deleting removes the number, name
  and recording; their answers stay, so results and other callers' ranks do not change.
- **Playing recordings** needs the Yemot system number and password in `.env`
  (`YEMOT_SYSTEM`, `YEMOT_PASSWORD`). Recordings are saved on the Yemot system in
  `YEMOT_NAMES_FOLDER`; the API fetches them through Yemot's web API. Without the credentials
  everything else works and the ♪ buttons report that the recording is unavailable.
- **Resume from question N** (live control, **מעבר לשאלה**): open any question after a restore or
  a disrupted question. Callers who already answered it are not asked again; a voided question
  can be played again from scratch.
- **Score check** (a game's results page, **בדיקת תקינות הניקוד**): compares each saved score with
  a fresh sum of the answers and with a replay of the audit log, and can rebuild the scores.

## Running on Vercel (free, no card)

The API and phone line run as a Vercel function, the dashboard as a Vercel site, and the data in
a free Neon database. Live screens refresh every 1.5 s instead of using a socket. Setup, deploy
and backups: [docs/vercel.md](docs/vercel.md).

## Security and emergencies

The phone line limits repeat calls, PIN guessing and flooding on its own; the host can block a
number on the Callers page. **מצב בטוח (safe mode)** in the top bar closes the line and freezes
the dashboard in an emergency; `node dist/cli/safe-mode.js on|off` does the same from the server.
`infra/rotate-secrets.sh` replaces a secret. Details, limits and procedures:
[docs/security.md](docs/security.md).

## Try a game without a phone

With the API running in development mode (`pnpm dev`):

```bash
export YEMOT_TOKEN=…                                   # the value from .env
export HOST_EMAIL=you@example.com HOST_PASSWORD=…     # a host from host:create
pnpm --filter @klikerim/call-sim sim demo --callers 20     # whole game, 20 simulated callers
pnpm --filter @klikerim/call-sim sim call --pin 123456     # be one caller, from the keyboard
```

### Load and crash tests

```bash
# 400 callers, polling as often as Yemot (every 4 s). Fails if an answer a caller was told was
# saved is missing, a score is wrong, a call fails, or p95 latency is over 500 ms.
pnpm --filter @klikerim/call-sim sim load --callers 400
# The same game through Caddy, with the API container killed and restarted mid-question.
pnpm --filter @klikerim/call-sim sim chaos --url http://localhost:8080 --callers 400
```

Change `--prefix` between runs less than 10 minutes apart, or the repeat-call limit refuses
the same simulated numbers.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test   # unit tests, no database
pnpm test:integration                      # real PostgreSQL via Testcontainers (needs Docker)
```

### End-to-end test

A host runs a whole game in Chromium while three simulated callers play by phone. It needs the
API, the database and a dashboard build that forwards `/api` to the API:

```bash
pnpm --filter @klikerim/web exec playwright install chromium     # once
API_URL=http://localhost:3001 NEXT_PUBLIC_SOCKET_URL=http://localhost:3001   pnpm --filter @klikerim/web build
pnpm --filter @klikerim/api start & pnpm --filter @klikerim/web start &
HOST_EMAIL=you@example.com HOST_PASSWORD=… pnpm --filter @klikerim/web test:e2e
```

`YEMOT_TOKEN` is read from `.env`. Set `E2E_SCREENSHOTS=<folder>` to save a picture of each step.
