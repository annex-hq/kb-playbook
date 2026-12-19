# Testing

## Tooling

- Vitest is the only runner for package code. Each package that has tests has a `test` script (`vitest run`) and a `vitest.config.ts` with `maxWorkers: 2`.
- `pnpm test` runs `turbo run test` (every package's `test` script) and then the `node:test` tests of the repository checks in `scripts/` (not a package).
- Tests are colocated with the code as `*.test.ts` (`*.test.tsx` for components). No test uses `it.concurrent`.
- `pnpm check:tests` (part of `pnpm lint`) fails when a package with a Vitest `test` script lacks `maxWorkers: 2`, or when a test file uses `.concurrent`.

## Levels

| Level       | What it covers                                                                                | Example                                                                                            |
| ----------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Unit        | A pure function, no I/O                                                                       | `packages/database/src/env.test.ts` (`validateEnv`)                                                |
| Component   | A React component rendered with Testing Library and `user-event` (keyboard, accessible names) | `apps/web/src/components/Button.test.tsx`                                                          |
| Integration | Code against the real schema on in-memory PGlite                                              | `packages/database/src/testing.test.ts` (reads and writes through `createTestDb`)                  |
| Integration | The authentication services against the real schema                                           | `packages/auth/src/service.test.ts` (`createAuth` on `createTestDb`)                               |
| Integration | The knowledge services against the real schema                                                | `packages/knowledge/src/service.test.ts` (`createTestKnowledge`)                                   |
| Integration | An API route handler with real bearer authentication                                          | `apps/web/src/app/api/openapi.json/route.test.ts` (`createTestAuth` from `@annex-hq/auth/testing`) |
| Integration | The rate limiter against the real schema                                                      | `packages/auth/src/rate-limit.test.ts` (`createRateLimiter` on `createTestDb`)                     |

Component tests start with `// @vitest-environment jsdom`; the other tests of `apps/web` run in Node. Accessibility is checked with `axe-core` run on the rendered component (see [interface-standards.md](interface-standards.md)). `apps/web/vitest.setup.ts` loads the `jest-dom` matchers and unmounts after each test.

There are no browser tests. A separate `e2e/` package (Playwright, dedicated non-production database, run on demand) is added with the first critical interface journey.

## Test database

`createTestDb()` (`@annex-hq/database/testing`) returns an in-memory PGlite database with the real migration files applied, plus `reset()` (empties every table) and `close()`. See [persistence.md](persistence.md).

`@annex-hq/auth/testing` (`createTestAuth()`) builds the authentication services on `createTestDb` with helpers (`newMember`, `newMemberWithToken`, `deactivate`), for channel tests in `apps/web`, which cannot import `@annex-hq/database`; the test replaces `requirePrincipal` of `@annex-hq/auth` with the one it returns (`vi.mock`). `@annex-hq/knowledge/testing` (`createTestKnowledge()`) builds the knowledge services on `createTestDb`, with an injectable clock and helpers (`newMember`, `rename`, `deactivate`) that act on the same database. The OpenAPI document is checked by `@seriousme/openapi-schema-validator`.

## Privacy and history tests

Written by the tickets that build each feature, following these rules:

- Privacy is tested over 3 channels: the service, the API route handlers, and the MCP tools through an SDK client on `InMemoryTransport`.
- Each channel is tested for these identities: unauthenticated, another member, author, `read_only` token, deactivated member, admin, impersonating admin.
- Every write is checked for a history line.
- A stale update is refused on every channel.

Feature-level acceptance for a whole surface lives in `*.feature.test.ts` beside the code it exercises. The consult scenarios (S1–S14) run in `packages/knowledge/src/consult.feature.test.ts`, `apps/web/src/app/api/consult/consult.feature.test.ts` and `apps/web/src/lib/mcp/consult.feature.test.ts`.
