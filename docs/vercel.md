# Running Klikerim on Vercel (free, no card)

The phone line and the API run as a Vercel function, the dashboard as a Vercel site, and the data
in a Neon PostgreSQL database. Everything is in Frankfurt, close to Israel. It is deployed from
your computer; GitHub is not needed.

**How it differs from a server of your own:**

- The dashboard and projector refresh every 1.5 seconds instead of updating instantly.
- After a quiet period the first request is a little slower, about 1–3 seconds, while a
  function and the database wake up.
- Vercel's free plan is for personal, non-commercial use. Going over its free amounts pauses
  the project until the next month.
- Backups: Neon keeps a short history. Run `backup` (below) after each game for a full copy.

## One-time setup

1. **Vercel:** sign up at [vercel.com](https://vercel.com) (free "Hobby" plan). Then run
   `npx vercel login` on this computer and approve the login in the browser. Or create a token
   (**Account Settings → Tokens**) and put it in `.env.vercel` as `VERCEL_TOKEN`.
2. **Neon:** sign up at [neon.tech](https://neon.tech) and create a project with
   PostgreSQL version 17 in region **AWS Europe Central 1 (Frankfurt)**. Then, on the project
   dashboard, click **Connect** and copy two connection strings:
   - with **Connection pooling ON**: the pooled string (its host contains `-pooler`)
   - with **Connection pooling OFF**: the direct string
3. **Create the file `.env.vercel`** in the repository root and paste the values in. It is
   never committed or uploaded.

   ```
   NEON_DATABASE_URL=postgresql://...-pooler...
   NEON_DIRECT_URL=postgresql://...
   DIAL_NUMBER=077-xxx-xxxx
   DASHBOARD_DOMAIN=klikerim-app.vercel.app   # optional: a nicer free name, if not taken
   ```

4. **Deploy, and create your dashboard login:**

   ```powershell
   $env:NODE_OPTIONS="--use-system-ca"
   pnpm build
   node infra/vercel/deploy.mjs --host you@example.com
   ```

   The script:
   - applies the database tables
   - asks for your new password
   - creates the two Vercel projects
   - deploys both
   - prints the dashboard address and the Yemot settings

   It generates the app's secrets on the first run and keeps them in `.env.vercel`.

5. **Yemot:** open the extension callers reach and paste the three printed lines into its
   settings (`type=api`, `api_link=…`, `api_hangup_send=yes`). Call the number to test.

## Every update

```powershell
pnpm build
node infra/vercel/deploy.mjs
```

## Backups

```powershell
node infra/vercel/backup.mjs     # saves backups/klikerim-<time>.dump (needs Docker)
```

How to restore is described at the top of `infra/vercel/backup.mjs`. Keep the `backups` folder
and `.env.vercel` safe. Together they can read every phone number.

## Safe mode and secrets

- **Safe mode:** use the button in the dashboard as usual. From your computer:

  ```powershell
  $env:DATABASE_URL="<NEON_DIRECT_URL>"; node apps/api/dist/cli/safe-mode.js on
  ```

- **Replacing a secret:** delete its line from `.env.vercel`, then run `deploy.mjs`. A new value
  is generated.
  - After replacing `YEMOT_TOKEN`, paste the new `api_link` into Yemot.
  - Don't do this for the two phone keys: stored numbers would become unreadable. Use
    `phone-keys:rotate` (see [security.md](security.md)) with `DATABASE_URL` set to the direct
    string, then put the new keys in `.env.vercel`.
