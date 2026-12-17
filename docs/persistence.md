# Persistence

Postgres on Neon, accessed with Drizzle. Everything lives in `packages/database`; only `packages/knowledge` and `packages/auth` call it (see [architecture.md](architecture.md)).

## Pieces

| Piece                                                                          | Role                                                                                                                                                                                   |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getDb()` (`src/client.ts`)                                                    | The application database: a `pg` pool over TCP (Neon and a local Postgres alike), created on first call, shared afterwards. Reads `DATABASE_URL` through `src/env.ts`.                 |
| `src/schema.ts`                                                                | Drizzle table definitions, matching the SQL files (the SQL files stay the source of the schema).                                                                                       |
| `migrations/`                                                                  | Numbered SQL files (`0000_init.sql`, `0001_….sql`, …) and `meta/_journal.json`, one entry per file.                                                                                    |
| `migrate(url)` (`src/migrate.ts`)                                              | Applies, in journal order, the migrations the database has not recorded, with the `drizzle-orm` migrator over a plain `pg` TCP connection (works on Neon and on a local Postgres).     |
| `pnpm --filter database migrate`                                               | Runs `migrate` on `DATABASE_URL` (the shell, else `.env.local`). The only way to migrate.                                                                                              |
| `pnpm --filter database verify-restore -- <url>` (`scripts/verify-restore.ts`) | Checks a restored database: recorded migrations equal the repository's files, every `public` table readable; exits non-zero otherwise. See [runbook.md](runbook.md).                   |
| `createTestDb()` (`@annex-hq/database/testing`)                                | An in-memory PGlite database with the same SQL files applied; `reset()` empties every table, `close()` frees it. Kept apart from the main entry so the application never loads PGlite. |

The migrator records each applied file in `drizzle.__drizzle_migrations`; running it again applies nothing. `0000_init` is empty: it proves the mechanism. `0001_rate_limits` creates `rate_limits` (see [security.md](security.md)); `0002_authentication` creates `users`, `auth_credentials`, `auth_sessions` and `auth_events`, `0003_api_tokens` creates `auth_tokens` and `0004_invitations` creates `auth_invitations` (see [authentication.md](authentication.md)), `0005_settings` creates `settings` (see [configuration.md](configuration.md)), `0006_entries` creates `entries` and the append-only history table `entry_history` (see [entries.md](entries.md)). Their Drizzle definitions are in `src/schema.ts`, exported by `src/index.ts`.

## Rules

- The schema is the SQL files. Never `drizzle-kit push`, never a manual migration.
- A migration file is never edited once applied. A mistake is fixed by a new migration.
- Migrations only add: no drop, no rename.
- Every file has its journal entry and every entry its file; `src/journal.test.ts` fails when they disagree, and when numbering or naming (`NNNN_name`) breaks.
- Status values and the `slug` format are protected by SQL `CHECK` constraints.
- History is an append-only table.
- Migrations apply in every Vercel build (staging, production, pull request previews) before `next build`, each on the database of its own environment; a failing migration fails the build. Local builds touch no database. A migration therefore runs on a preview database, then on staging after the merge, then on production after the promotion.
- Tests apply the same files on PGlite, never a hand-built schema.

## Adding a migration

Write the next numbered `.sql` file in `packages/database/migrations/`, add its entry to `meta/_journal.json` (`idx`, `version: "7"`, `when` as a larger millisecond timestamp than the previous entry, `tag` = file name without `.sql`, `breakpoints: true`), then run `pnpm --filter database test`.

## Tests

`pnpm --filter database test` (Vitest) covers `createTestDb` and `reset`, `migrate` run twice against a Postgres reached over TCP (PGlite behind `@electric-sql/pglite-socket`), the journal and SQL file consistency, `verify` of `verify-restore` (`scripts/verify-restore.test.ts`), `getDb` and the environment validation. See [testing.md](testing.md) for the test strategy.
