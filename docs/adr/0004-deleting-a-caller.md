# 4. Deleting a caller keeps their answers

Date: 2026-12-09 · Status: accepted

## Context

A caller may ask to be deleted. Their phone number, typed name and recorded name are personal
data. Their answers are part of past games: other callers' scores, ranks and per-question results
were computed with them.

## Decision

Deleting a caller (`DELETE /api/callers/:id`) clears `phone_hash`, `phone_enc`,
`display_name` and `name_audio_path`, sets `forgotten_at`, and asks Yemot to delete the
recording (best effort, logged if it fails). Answers and session scores stay. The caller appears
as "משתתף שנמחק" (deleted participant). The audit event records only the participant ID.

A later call from the same number cannot be linked to the deleted caller: the hash is gone, so it
starts over as a new caller and is asked for a name again.

## Consequences

- Past results and ranks never change when someone is deleted.
- Nothing left in the database identifies the person.
- In v1 one organisation has one host account; with several hosts, a deletion by one host
  affects how that caller appears to the others, which is the intended effect of a deletion.
