# Testing

## Tooling

- Vitest is the only runner for package code. Each package that has tests has a `test` script (`vitest run`) and a `vitest.config.ts` with `maxWorkers: 2`.
- `pnpm test` runs `turbo run test` (every package's `test` script) and then the `node:test` tests of the repository checks in `scripts/` (not a package).
- Tests are colocated with the code as `*.test.ts`. No test uses `it.concurrent`.
- `pnpm check:tests` (part of `pnpm lint`) fails when a package with a Vitest `test` script lacks `maxWorkers: 2`, or when a test file uses `.concurrent`.

## Levels

| Level       | What it covers                                   | Example                                                                           |
| ----------- | ------------------------------------------------ | --------------------------------------------------------------------------------- |
| Unit        | A pure function, no I/O                          | `packages/database/src/env.test.ts` (`validateEnv`)                               |
| Integration | Code against the real schema on in-memory PGlite | `packages/database/src/testing.test.ts` (reads and writes through `createTestDb`) |
| Integration | The rate limiter against the real schema         | `packages/auth/src/rate-limit.test.ts` (`createRateLimiter` on `createTestDb`)    |

There are no browser tests. A separate `e2e/` package (Playwright, dedicated non-production database, run on demand) is added with the first critical interface journey.

## Test database

`createTestDb()` (`@annex-hq/database/testing`) returns an in-memory PGlite database with the real migration files applied, plus `reset()` (empties every table) and `close()`. See [persistence.md](persistence.md).

## Privacy and history tests

Written by the tickets that build each feature, following these rules:

- Privacy is tested over 3 channels: the service, the API route handlers, and the MCP tools through an SDK client on `InMemoryTransport`.
- Each channel is tested for these identities: unauthenticated, another member, author, `read_only` token, deactivated member, admin, impersonating admin.
- Every write is checked for a history line.
- A stale update is refused on every channel.
