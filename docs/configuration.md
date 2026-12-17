# Configuration

Two kinds of configuration, kept apart.

## Deployment variables

Environment variables, set per environment in Vercel and locally in the `.env.local` of the repository root (gitignored, never committed).

Next reads env files in `apps/web` only, so its `dev`, `build` and `start` scripts go through `apps/web/scripts/next.mjs`, which loads the root file; `migrate` loads it too. A variable already set in the shell wins. `turbo.json` lists the file among the build inputs, so a changed value rebuilds.

- Each application or package that needs variables has one `env.ts` (t3-env + zod). It reads `process.env`, validates it and exports a typed `env` object. `apps/web/src/env.ts`, `packages/database/src/env.ts` (which reads `DATABASE_URL` for `getDb()` and the migration script, on first use through `getEnv()`, so that importing the package never needs a database) and `packages/auth/src/env.ts` (which reads `SETUP_SECRET`).
- `process.env` appears nowhere else: the Biome rule `noProcessEnv` (an error in `biome.json`, turned off for the `env.ts` files alone) fails `pnpm lint` on any other read.
- Validation runs when the app or the build starts (`next.config.ts` imports `env.ts`). An invalid or missing variable stops it with an error that names the variable, never its value.
- Every deployed environment validates: staging, previews and production all have a database (see [deployment.md](deployment.md)).
- `.env.example` lists every variable, with a comment. A test (`apps/web/src/env.test.ts`) fails when it differs from the variables declared in `env.ts`.
- A variable read at build time is also declared in `turbo.json` (`tasks.build.env`); the same test checks it.
- `scripts/check-env` reports a missing or invalid `DATABASE_URL`, `APP_URL` or `SETUP_SECRET` in `.env.local` (names only), and `scripts/setup` copies `.env.local` from the main clone into each new worktree.

| Variable       | Rule                                                                                                                                                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL` | Postgres URL (`postgres://` or `postgresql://`), required                                                                                                                                                                                                |
| `APP_URL`      | Absolute `http(s)` URL of the deployment, required                                                                                                                                                                                                       |
| `SETUP_SECRET` | At least 24 characters; required in production (`VERCEL_ENV=production`) and in staging (`VERCEL_ENV=preview` with `VERCEL_GIT_COMMIT_REF=main`), optional elsewhere. Authorizes creating the first account (see [authentication.md](authentication.md)) |

A ticket that adds a variable updates `env.ts`, `.env.example`, `turbo.json` when it is read at build time, `scripts/check-env` when the variable is needed locally, and this table.

## Application settings

Settings an admin can change live in a `settings` database table with a default in code, never in the environment: application name (default "Knowledge base", 60 characters max), invitation link validity (default 3 days), days before an entry is flagged not verified (default 180).

The `settings` table (`key`, `value` as JSON) holds a row only for a setting an admin changed. The invitation link validity has the key `invitation_validity_days`, a whole number from 1 to 30, set in the Invitations tab of `/accounts` (see [authentication.md](authentication.md)).
