# Klikerim

Live quizzes and polls from any phone, including kosher keypad-only phones. Callers dial a
number and press 1–4; the host runs the game from a web dashboard shown on a projector.

> Status: **Stage 2 of 5 – phone core**: callers can join by PIN, answer and hear their score.
> The host dashboard comes in stage 3; until then games are driven by dev-only endpoints.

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
pnpm dev                          # API on :3001, dashboard on :3000
```

Whole stack in containers: `docker compose up --build`, then open http://localhost:8080.

## Try a game without a phone

With the API running in development mode (`pnpm dev`):

```bash
export YEMOT_TOKEN=…   # the value from .env
pnpm --filter @klikerim/call-sim sim demo --callers 20     # whole game, 20 simulated callers
pnpm --filter @klikerim/call-sim sim call --pin 123456     # be one caller, from the keyboard
```

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test   # unit tests, no database
pnpm test:integration                      # real PostgreSQL via Testcontainers (needs Docker)
```
