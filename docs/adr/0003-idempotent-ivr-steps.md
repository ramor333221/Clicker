# 3. Idempotent IVR steps: unique input names, a row lock and stored replies

Date: 2026-12-09 · Status: accepted

## Context

Yemot sends one HTTP request per call step and resends every value collected so far. Requests
can be retried by the network, can overlap, and the server can crash between any two of them.
Yemot may also skip a `read` whose value name already holds a value in the call.

## Decision

- Every step asks for a value under a new name (`pin1`, `w2`, `ans3`); `call_states.pending_input`
  records which name the server is waiting for and `seq` counts steps.
- Each request runs in one transaction that first locks its own `call_states` row
  (`INSERT … ON CONFLICT DO NOTHING`, then `SELECT … FOR UPDATE`), so requests of one call never
  interleave, while different callers never wait for each other.
- The server stores a fingerprint of the last request and the exact reply. A repeat is a retry,
  and gets the stored reply, when the server was waiting for a value, or when it arrives within
  `IVR_RETRY_WINDOW_MS` (default 1.5 s) of a playback-only reply. After a playback-only reply
  Yemot legitimately repeats the same values once playback ends, so the window tells the two apart.
- Answers are inserted with `ON CONFLICT DO NOTHING`; the score moves only if a row was inserted.

## Consequences

- Retries, duplicates and crashes never count an answer twice (covered by integration tests).
- A retry that arrives later than the window after a playback reply is treated as the end of
  playback, so that caller's answer clock starts slightly early. Deadlines are still enforced.
- The window must stay shorter than the shortest playback; questions always take several seconds.
