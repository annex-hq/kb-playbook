# Architecture

pnpm + Turborepo monorepo. Packages are scoped `@annex-hq/<name>`. Code and documentation are in English.

## Structure

| Path                 | Role                                                                                 |
| -------------------- | ------------------------------------------------------------------------------------ |
| `apps/web`           | Next.js 16 App Router app: UI, API and the in-process MCP server                     |
| `packages/knowledge` | Entries: visibility, permissions, history; every read and write                      |
| `packages/auth`      | Authentication, identity and the rate limiter (`limit()`)                            |
| `packages/database`  | Schema, `getDb()` and numbered SQL migrations; no product rule                       |
| `scripts/`           | Worktree setup, environment check, boundary, docs, version and commit-message checks |

Inside `apps/web/src`:

- `app/`: routes, with `_components/` (components private to a route) and `_includes/` (route-private helpers);
- `components/`: shared components;
- `lib/`: business glue between the app and the packages;
- `utils/`: generic helpers with no business knowledge.

## Layer rules

Imports go strictly downward.

- `apps/*` import only the business packages (`@annex-hq/knowledge`, `@annex-hq/auth`).
- Only `packages/knowledge` and `packages/auth` call the database.
- `packages/database` holds the schema, `getDb()` and the migrations, and no product rule.
- `apps/web` never imports `@annex-hq/database`.
- Every entry read and write goes through `packages/knowledge`, which applies visibility, permissions and history.
- The MCP server is served in-process by `apps/web` and calls the services directly, with no HTTP call to `/api`.

## Checks

`@annex-hq/knowledge/rules` is pure (it imports nothing): it holds the input rules and the list sorts that the services and the client components share. The other entry points of the business packages reach the database and stay on the server.

`pnpm check:boundaries` scans `apps/web` for imports of (and dependencies on) `@annex-hq/database` and fails on any. It runs in `pnpm lint`; its own test (`scripts/check-boundaries.test.mjs`) runs in `pnpm test`.

`pnpm check:docs` fails when a `docs/*.md` file is not linked from `docs/README.md`. It runs in `pnpm lint`; its test (`scripts/check-docs.test.mjs`) runs in `pnpm test`.

`pnpm check:versions` fails when a `package.json` holds a `^` or `~` range. It runs in `pnpm lint`; its test (`scripts/check-versions.test.mjs`) runs in `pnpm test`.

`pnpm check:tests` fails when a package with a Vitest `test` script lacks `maxWorkers: 2` in its `vitest.config.ts`, or when a test file uses `.concurrent`. It runs in `pnpm lint`; its test (`scripts/check-tests.test.mjs`) runs in `pnpm test`. See [testing.md](testing.md).

`scripts/check-commit-msg.mjs` is the Conventional Commits check run by the `commit-msg` hook; its test runs in `pnpm test`. See [conventions.md](conventions.md).
