# Security and emergencies

This page is for whoever runs the Klikerim server. It covers what the system defends against
on its own, what to do in an emergency, and how to replace a secret.

## What is protected, and how

| Threat                                            | Defence                                                                              | Setting                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------- |
| Someone calls `/ivr/yemot` pretending to be Yemot | Secret token in the extension link, compared in constant time                        | `YEMOT_TOKEN`                     |
| The token leaks                                   | Optional: only Yemot's own addresses may call `/ivr`                                 | `YEMOT_ALLOWED_IPS`               |
| One number dials again and again                  | New calls from that number are refused with a short message                          | `CALLS_PER_NUMBER_10MIN` (20)     |
| Guessing PINs to get into someone else's game     | 3 tries per call; a number with too many wrong PINs in an hour cannot enter one      | `PIN_FAILS_PER_NUMBER_HOUR` (10)  |
| Guessing PINs from many numbers at once           | Above the system-wide rate, one wrong PIN ends the call. A correct PIN still gets in | `PIN_FAILS_SYSTEM_MINUTE` (60)    |
| A broken or hostile client flooding one call      | The call is ended                                                                    | `IVR_REQUESTS_PER_CALL_10S` (40)  |
| A caller who harasses                             | The host blocks the number on the **Callers** page; its calls end at once            | —                                 |
| Stolen dashboard passwords                        | argon2id hashes, login rate limit, session in an HttpOnly cookie                     | —                                 |
| Browser attacks on the dashboard                  | Security headers (Helmet), strict CORS, SameSite cookie                              | `WEB_ORIGIN`                      |
| A leaked database copy                            | Phone numbers are stored only as a keyed hash and an encrypted copy                  | `PHONE_HASH_KEY`, `PHONE_ENC_KEY` |
| Vulnerable dependencies and code                  | `pnpm audit` and CodeQL on every change                                              | CI                                |

Callers whose number is hidden are not counted by the per-number limits; the system-wide PIN
limit and the per-call limit still apply to them.

Every block, unblock and safe-mode switch is written to the `domain_events` log, with who did it.

### Finding Yemot's addresses

To use `YEMOT_ALLOWED_IPS`, find the addresses Yemot calls from: leave it empty, place a test
call, and read the `ip` field of the `/ivr/yemot` lines in the API log
(`docker compose -f docker-compose.prod.yml logs api | grep ivr`). Ask Yemot
support whether their servers use more addresses. Set for example
`YEMOT_ALLOWED_IPS=203.0.113.10, 203.0.113.0/28` and restart the API. If the list is wrong,
every call is refused, so place a test call after every change.

## Emergency: safe mode

Safe mode **closes the phone line** (callers hear "הקו סגור כרגע" and the call ends) and makes
the **dashboard read-only**: nothing can be created, changed or deleted. Logging in still works.
Use it when something is wrong and you need time: a suspected stolen host password, a flood of
calls, data that looks wrong.

- From the dashboard: **מצב בטוח** in the top bar. A red banner shows while it is on, with a
  button to switch it off.
- From the server, when the dashboard cannot be reached:

  ```sh
  cd /opt/klikerim
  docker compose -f docker-compose.prod.yml --env-file .env exec api node dist/cli/safe-mode.js on
  # ... later: off, or status
  ```

The API notices the switch within 2 seconds; nothing restarts. Calls already on the line end
at their next step.

## Replacing a secret

Run these on the server, between games: the API restarts for a few seconds. Each keeps a copy
of the old settings as `.env.bak-<time>`. Delete that copy once everything works, since it holds
the old secret.

```sh
cd /opt/klikerim
./rotate-secrets.sh yemot-token   # then paste the printed link into Yemot's extension settings
./rotate-secrets.sh jwt           # every host is logged out
./rotate-secrets.sh db-password
./rotate-secrets.sh phone-keys    # re-encrypts every stored phone number
```

| Secret              | When to replace it                                              | What happens                                                                  |
| ------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `YEMOT_TOKEN`       | It was shown to anyone, or calls arrive that Yemot did not make | Calls are refused until Yemot's extension has the new link: update it at once |
| `JWT_SECRET`        | A host's session may be stolen, or a host leaves                | All hosts log in again                                                        |
| `POSTGRES_PASSWORD` | The `.env` file or a server account may have been exposed       | Nothing visible                                                               |
| Phone keys          | A database copy or a backup leaked together with `.env`         | Nothing visible. Backups taken before still use the old keys                  |

Also replace a host's password with `host:create` (it resets an existing host).

If the phone-key rotation fails part way, nothing is saved: it runs as one transaction, and the
old keys stay in `.env`.

## Reporting a problem

Found a weakness? Write to the system owner privately rather than opening a public issue.
