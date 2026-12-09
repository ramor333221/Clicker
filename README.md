# Klikerim

Live quizzes and polls from any phone, including kosher keypad-only phones. Callers dial a
number and press 1–4; the host runs the game from a web dashboard shown on a projector.

> Status: **Stage 1 of 5 – foundation** (monorepo, database schema, Docker, health checks, CI).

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
packages/     shared domain logic, Yemot adapter, zod contracts (from stage 2)
infra/        production Compose file, Caddyfile, systemd unit
docs/adr/     architecture decision records
```

## Local development

Requirements: Node 22, pnpm 9 (`corepack enable pnpm`), Docker.

```bash
cp .env.example .env              # then fill in the secrets
pnpm install
docker compose up -d postgres     # database only
pnpm --filter @klikerim/api prisma:deploy
pnpm dev                          # API on :3001, dashboard on :3000
```

Whole stack in containers: `docker compose up --build`, then open http://localhost:8080.

## Checks

```bash
pnpm lint && pnpm typecheck && pnpm test   # unit tests, no database
pnpm test:integration                      # real PostgreSQL via Testcontainers (needs Docker)
```
