# Clicker

Live quizzes and polls from any phone, including kosher keypad-only phones. The host shows the
questions on a projector; callers dial a number, enter the game code and press 1–4. Results
appear on the screen at once.

- Dashboard: https://klikerim-app.vercel.app
- API health check: https://klikerim-api.vercel.app/ready

The code was first called Klikerim, so packages and some internal names still use `klikerim`.
The dashboard and projector are in Hebrew (right to left); the code and its docs are in English.

## What it does

**For the host (web dashboard)**

- **Quiz editor on one screen:** quiz questions with one right answer, poll questions, one practice
  question first (no points), parts with a name and colour shown on the projector between rounds,
  2–4 answers, time per question, and a closing message. A preview shows what the screen shows and
  what callers hear. A quiz that has been played is locked; parts and the closing message can still
  change, and "duplicate" makes an editable copy.
- **Control page on one screen:** one big button always moves the game to its next step (open the
  next question, close it and show results, show the next part, finish). Also: start from any
  question, skip, pause (the clock stops and nobody can answer), void a question, fix the right
  answer (scores are recomputed), sounds, and the top 10 or all players on the projector in Hebrew
  or English.
- **Explanations:** a "הסברים" button beside every game shows what is happening now, what to press
  and what each button on the page does. The help page (`/help`) uses the same texts
  (`apps/web/src/lib/guide.ts`).
- **Trial game:** until the admin approves a quiz, its host can open a trial: 5 minutes, at most 2
  players, no approval needed, the same buttons as a real game and a "trial" sign on both screens.
  It takes over the question order and screen language of the game that waits for approval. Trials
  do not lock the quiz and leave the history after 24 hours.
- **Callers:** names typed by the host or imported from Excel are shown instead of numbers. A
  number can be blocked. History keeps results per question and per caller, with a score check.

**For callers (phone, via Yemot HaMashiach)**

They hear a welcome and a privacy notice, enter the 6-digit code, then hear a tone for each
question and press a key. Questions are shown on the screen only, and the phone never says whether
an answer was right. At the end a caller hears their score and place. A caller who hangs up and
calls again goes straight back into the game.

## Accounts and approvals

- Anyone can sign up, with email and password or with Google.
- Every game a non-admin opens waits for the admin. Until it is approved its code shows as `******`
  and callers cannot join. An approval lasts 30 days and can be renewed; within them the same quiz
  can be opened again without waiting.
- The admin sees and runs every host's quizzes, games and callers, can block or delete accounts
  (blocking ends their running games), and switches safe mode. With `RESEND_API_KEY` and
  `ADMIN_NOTIFY_EMAIL` set, the admin gets an email for each request.
- A host sees only their own quizzes, games and callers. Details: [permissions-check.md](permissions-check.md).

## Architecture

```
Callers ──dial──▶ Yemot HaMashiach (IVR) ──HTTPS + token──▶ API (NestJS) ──▶ PostgreSQL
Host browser ─────────────────────────────HTTPS───────────▶ Web (Next.js)
```

- **Stateless API.** Every call step is one HTTP request; PostgreSQL holds all state, so a crash
  or redeploy between two keypresses goes unnoticed.
- **Idempotent answers.** A unique key on `(session, question, participant)` makes retries no-ops.
- **Timers are data.** Question deadlines, breaks, approvals and trials are computed from saved
  timestamps, never from in-memory timers or scheduled jobs.
- **Live screens.** On Vercel the dashboard and projector refresh every 1.5 seconds. On a server
  of your own they update over a socket.

## Repository layout

```
apps/api            NestJS API: IVR webhook, game logic, auth, admin, clean-up, health
apps/web            Next.js dashboard, projector view, help, about, privacy and terms pages
packages/domain     pure game state machine, scoring and phone-menu logic (no framework)
packages/yemot      typed parser and builder for the Yemot API text format
packages/contracts  zod schemas and limits shared by the API and the dashboard
tools/call-sim      fake phone for tests, demos and load tests
infra/              Vercel deploy script, production Compose file, Caddyfile, systemd unit
docs/               Vercel hosting, security, architecture decision records
```

## Hosting (Vercel and Neon, free)

The API and phone line run as a Vercel function, the dashboard as a Vercel site, and the data in a
Neon PostgreSQL database in Frankfurt. Deploying is done from a computer, not from GitHub:

```powershell
$env:NODE_OPTIONS="--use-system-ca"
node infra/vercel/deploy.mjs      # applies database migrations, then deploys the API and the dashboard
```

The secrets live in `.env.vercel`, which is never committed. Setup, backups and limits:
[docs/vercel.md](docs/vercel.md).

## Local development

Requirements: Node 22, pnpm 9 (`corepack enable pnpm`), Docker.

```bash
cp .env.example .env              # then fill in the secrets
pnpm install
docker compose up -d postgres     # database only, on localhost:5433
pnpm --filter @klikerim/api prisma:deploy
pnpm --filter @klikerim/api build
HOST_PASSWORD='…' pnpm --filter @klikerim/api host:create you@example.com --admin   # the admin login
pnpm dev                          # API on :3001, dashboard on :3000
```

Open http://localhost:3000, log in, write a quiz and press **הפעלה** (start). On the control page,
**הצגת המסך למשתתפים בחלון חדש** opens the projector view. `DIAL_NUMBER` (or
`NEXT_PUBLIC_DIAL_NUMBER`) sets the number shown to callers.

Running `host:create` again for the same email changes the password; without `HOST_PASSWORD` it
asks for it. Whole stack in containers: `docker compose up --build`, then open http://localhost:8080.

### Yemot settings

- `YEMOT_TOKEN`: the secret Yemot sends with every request to `/ivr/yemot`.
- `YEMOT_SYSTEM`, `YEMOT_PASSWORD`, `YEMOT_NAMES_FOLDER`: let the API play callers' recorded
  names through Yemot's web API. Without them everything else works.
- `YEMOT_TONES`: `on` plays the question and "saved" tones.

## Data kept

- Ended games, with their answers, are deleted 30 days after they end; trial games 24 hours after
  they end. A daily job does this (`/internal/cleanup`, protected by `CRON_SECRET`).
- Phone numbers are stored encrypted, with a keyed hash for look-ups.
- The public privacy policy, terms and accessibility statement are at `/privacy`, `/terms` and
  `/accessibility`.

## Security and emergencies

The phone line limits repeat calls, PIN guessing and flooding on its own; a host can block a
number. **מצב בטוח** (safe mode), switched by the admin, closes the line and freezes the dashboard;
`node dist/cli/safe-mode.js on|off` does the same from a server. `infra/rotate-secrets.sh` replaces
a secret. Details, limits and procedures: [docs/security.md](docs/security.md).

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

Change `--prefix` between runs less than 10 minutes apart, or the repeat-call limit refuses the
same simulated numbers.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test   # unit tests, no database
pnpm test:integration                      # real PostgreSQL via Testcontainers (needs Docker)
```

The integration tests start a database each; on a slow computer run a few files at a time, for
example `pnpm --filter @klikerim/api exec vitest run --dir test trial ivr`.

### End-to-end test

A host runs a whole game in Chromium while three simulated callers play by phone. It needs the
API, the database and a dashboard build that forwards `/api` to the API:

```bash
pnpm --filter @klikerim/web exec playwright install chromium     # once
API_URL=http://localhost:3001 NEXT_PUBLIC_SOCKET_URL=http://localhost:3001 pnpm --filter @klikerim/web build
pnpm --filter @klikerim/api start & pnpm --filter @klikerim/web start &
HOST_EMAIL=you@example.com HOST_PASSWORD=… pnpm --filter @klikerim/web test:e2e
```

`YEMOT_TOKEN` is read from `.env`. Set `E2E_SCREENSHOTS=<folder>` to save a picture of each step.
