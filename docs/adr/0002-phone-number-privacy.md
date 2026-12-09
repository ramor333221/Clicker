# 2. Store phone numbers as a keyed hash plus an encrypted copy

Date: 2026-12-09 · Status: accepted

## Context

Callers are recognised by caller ID, so the system must look a number up quickly. The design also
requires an encrypted phone-number column and no phone numbers in logs.

## Decision

`participants.phone_hash` holds HMAC-SHA256(number, PHONE_HASH_KEY) with a unique index, used for
look-ups. `participants.phone_enc` holds the number encrypted with AES-256-GCM (PHONE_ENC_KEY),
decrypted only to show it to the host. Request logs drop the whole query string.

## Consequences

- A database dump alone does not reveal numbers.
- Rotating PHONE_HASH_KEY requires re-hashing from the decrypted numbers (a one-off script).
- "Delete on request" clears both columns.
