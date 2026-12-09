# 1. One VM, a stateless API and PostgreSQL as the only state

Date: 2026-12-09 · Status: accepted

## Context

Up to 200 callers answer at once. Yemot sends one HTTP request per call step. The system must
survive crashes, redeploys and dropped calls without losing an answer, at zero running cost.

## Decision

Run proxy, API, web and PostgreSQL as four containers on one Oracle Cloud Always Free VM.
The API keeps nothing in memory between requests: call position, game state and timers are rows
in PostgreSQL. Live dashboard updates use PostgreSQL LISTEN/NOTIFY instead of Redis.

## Consequences

- Any restarted process continues from the database; recovery needs no special code path.
- One VM is a single point of failure; it is covered by continuous WAL backups and a scripted
  rebuild (target: back within 30 minutes, at most 1 minute of data lost).
- Scaling past one VM later needs a shared LISTEN/NOTIFY fan-out, which PostgreSQL already provides.
