## Worktree setup

`agent-setup.json` names the commands that prepare a worktree (`setup`) and check what the
project needs (`check`). Run `setup` in every new worktree, manual sessions included. Run
`check` once before starting a piece of work, not in the worktrees created while doing it. A
change that adds a variable, an access or an install step updates these commands in the same
change.

## Layers

Layers: `apps/*` import only `knowledge` and `auth`; only `packages/knowledge` and `packages/auth` call the database; `packages/database` holds schema, `getDb()` and migrations, no product rule; `apps/web` never imports `@annex-hq/database`.

## Business layer

Every service of `packages/knowledge` and `packages/auth` takes the `Principal` as its first argument; channels (interface, API, MCP) resolve it once and never apply rights themselves. See `docs/business-layer.md`.

## Documentation

A change that alters behaviour, structure, commands or a decision updates the documents in `docs/` that describe it, and `docs/README.md`, in the same change. Durable documentation states the present.

## Commands

Node comes from `.nvmrc`; pnpm from `corepack enable`.

- Install: `scripts/setup` (dependencies with `pnpm install --frozen-lockfile`, then the agent tooling with `agent-deck install --frozen`).
- Run: `pnpm --filter @annex-hq/web dev`.
- Check: `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- Build: `pnpm build`.

## Documentation location

`docs/` holds the project documentation; `docs/README.md` indexes it.

## Agent tooling

Agent plugins, skills, agents and MCP servers are declared in the `@toolmesh/agent-deck` configuration and pinned in its lockfile; none is installed outside it. Instructions to agents live in `AGENTS.md` or `CLAUDE.md`.

## Authentication

Authentication: opaque sessions (SHA-256 stored), `auth_*` tables separate from `users`, one principal resolver; see `docs/authentication.md` and the ADR.

## Configuration

Deployment variables are read and validated in one `env.ts` (t3-env + zod); `process.env` appears nowhere else (Biome `noProcessEnv`). `.env.example` lists every variable; `.env.local` is never committed. A variable read at build time is also declared in `turbo.json` (`tasks.build.env`). Settings an admin can change live in a `settings` database table with a default in code, never in the environment: application name (default "Knowledge base", 60 characters max), invitation link validity (default 3 days), days before an entry is flagged not verified (default 180). Each Vercel build applies migrations to the database of its own environment; local builds touch no database. `SETUP_SECRET` (at least 24 characters, required in production and staging) authorizes the first account. `IMPERSONATION_ENABLED` (boolean, default `false`, deployment variable only) is declared by the ticket that uses it.

## Hosting

Vercel (Root Directory `apps/web`, build command in `apps/web/vercel.json`: migrations then `next build`) + Neon. `main` deploys to staging; `production` deploys to production and only moves by fast-forward to a commit of `main` checked on staging; no `develop`. One Neon database per environment, and one per non-draft pull request preview (`.github/workflows/preview.yml`), derived from staging, never from production. Variables are entered in Vercel per environment, `.env.example` is the reference; see `docs/deployment.md`. Scheduled routes, if any, live under `/api/cron/*` and require `Authorization: Bearer $CRON_SECRET`. A failing Vercel build is reproduced locally before fixing.

## Persistence

Schema = numbered SQL files in `packages/database/migrations/` with `meta/_journal.json`. The `drizzle-orm` migrator applies them in every Vercel build (staging, production, previews), each on its own environment's database, before `next build`; a failing migration fails the build. Never `drizzle-kit push`, never a manual migration; an applied migration is never edited; migrations only add (no drop, no rename). Status values and the `slug` format are protected by SQL `CHECK` constraints. History is an append-only table. Tests apply the same files on in-memory PGlite.

Backup and restore: see `docs/runbook.md`; a restore drill is logged there before any real data.

## Tests

Vitest, one `test` script per package run by `turbo run test`, colocated `*.test.ts`, `maxWorkers: 2`, no `it.concurrent`. Test database: in-memory PGlite via `createTestDb` (`packages/database`), real migrations. Privacy is tested over 3 channels (service, API route handlers, MCP tools through an SDK client on `InMemoryTransport`) × identities (unauthenticated, another member, author, `read_only` token, deactivated member, admin, impersonating admin); every write is checked for a history line; stale updates are refused on every channel. Browser tests, when they exist, live in a separate `e2e/` package on a dedicated database, run on demand.

## CI

`.github/workflows/check.yml` on pull requests to `main` and pushes to `main` and `production` runs `pnpm test`, `pnpm typecheck`, `pnpm lint` with no secret; Node version from `.nvmrc`, pnpm from `packageManager`; actions pinned by major version, bumped through Renovate. `pnpm build` and end-to-end tests stay out of CI. Dependencies are exact versions with a lockfile; lint and format use Biome alone.

<!-- agent-deck:skills:start -->
## Skills

- **Code change.** If the `doc-sync` skill is available, follow it in the same task to bring the project's documentation up to date with what changed. Do not wait for a separate request to update the documentation.
- **Branch.** If the `branch-name` skill is available, follow it when naming or creating a branch.
- **Changelog.** If the `changelog` skill is available, follow it when updating `CHANGELOG.md` or cutting a release.
- **Commit.** If the `commit` skill is available, follow it when committing. Commit only when the user asks.
- **Pull request.** If the `pr-description` skill is available, follow it when opening a pull request.

<!-- agent-deck:skills:end -->
