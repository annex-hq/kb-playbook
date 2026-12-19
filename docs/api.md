# API

The REST API is one of the three channels onto the business layer (see [business-layer.md](business-layer.md)). It lives in `apps/web/src/app/api/…`; the shared code is in `apps/web/src/lib/api/`.

## Surfaces and authentication

| Surface   | Path             | Behaviour                                                                                     |
| --------- | ---------------- | --------------------------------------------------------------------------------------------- |
| `consult` | `/api/consult/*` | Read-only whatever the token; active entries only.                                            |
| `manage`  | `/api/manage/*`  | A member's own maintenance; a write needs a `full_access` token (a `read_only` one gets 403). |

`GET /api/openapi.json` (the specification) is a `consult` route.

Only a bearer token is accepted: `Authorization: Bearer <token>`. The session cookie is never read on `/api/*`, so a request carrying only the cookie is answered 401. Tokens and their resolution are described in [authentication.md](authentication.md).

## `withApi`

Every route handler is wrapped in `withApi({ surface, handler })` (`lib/api/with-api.ts`). It resolves the principal with `requirePrincipal({ surface: "api", authorization, clientKey })`, refuses the writes the credential or the surface forbids, calls `handler({ request, principal, surface, params, searchParams })` and turns a thrown typed error into the JSON error body. The handler returns a `Response` and applies no right itself: it calls a service with the principal. A test (`lib/api/routes.test.ts`) fails when a `route.ts` exports a method that is not wrapped in `withApi`.

`clientKey` is the first address of `X-Forwarded-For`, else `X-Real-IP`; it feeds the failed-bearer rate limit.

## Errors

Every error answer is `{ "error": { "code": string, "message": string, "fields"?: string[] } }`, built by `toErrorResponse`.

| Status | `code`                        | Thrown as                                                                                                                  |
| ------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 401    | `unauthenticated`             | `AuthenticationError` (no token, invalid or revoked token, deactivated member); sends `WWW-Authenticate: Bearer`           |
| 403    | `forbidden`                   | `ForbiddenError` (its message is shown); also a write with a `read_only` token, and any write on `consult`                 |
| 404    | `not_found`                   | `NotFoundError`: missing, not visible, or not `active` on `consult`, always the same answer                                |
| 409    | `slug_taken`, `entry_changed` | `ConflictError(code, message)` (`@annex-hq/knowledge`); `entry_changed` is an update on an entry changed since it was read |
| 422    | `validation_failed`           | `ValidationError(message, fields)`, with the invalid field names in `fields`                                               |
| 429    | `rate_limited`                | `RateLimitedError`; sends `Retry-After`                                                                                    |
| 500    | `internal_error`              | Any other error; the message tells nothing about the cause                                                                 |

A refusal to make an entry private by someone but its author is a `ForbiddenError("Only the original author can make this entry private")`.

Request bodies and queries are validated with `parseOrThrow(schema, value)` (`lib/api/validation.ts`), which throws the `ValidationError` naming each invalid field (dotted path).

## Pagination

A list endpoint takes `limit` (default 100, capped at 200: a larger value is lowered, not refused) and `offset` (default 0); an invalid value (negative offset, `limit` below 1, not an integer) is a 422. `parsePagination(searchParams)` returns `{ limit, offset }`; `paginated(items, total, pagination)` builds the answer `{ items, total, limit, offset }`; `paginationQuery` and `paginatedSchema(item)` describe them in the specification.

## Consult read routes

`GET /api/consult/entries` — index of visible `active` entries: `{ items, total, limit, offset }`. Query: `q`, `tag`, `notVerified`, `sort`, `order`, `limit`, `offset` (no `status`). Each item: `slug`, `title`, `summary`, `tags`, `status`, `private`, `updatedAt`, `verifiedAt`.

`GET /api/consult/entries/{slug}` — one visible `active` entry, all entry fields except owner and history; `category` is `null` until increment 2. Missing, hidden or not `active`: 404.

`GET /api/consult/categories` — `{ items: [] }` until increment 2.

## Specification

`GET /api/openapi.json` returns an OpenAPI 3.1 document built by `buildOpenApi(apiRoutes)` (`lib/api/openapi.ts`) from the `RouteSpec` list in `lib/api/routes.ts`, using the zod schemas that validate the requests (`z.toJSONSchema`). It documents the two surfaces, the bearer scheme, the error shape (`components.schemas.Error`) and the pagination. Every route gets 401, 429 and 500; a route lists its own 403, 404, 409 and 422 in `errors`.

## Add a route

1. Write the zod schemas of its query and body, and the response schema.
2. Create `apps/web/src/app/api/<surface>/…/route.ts` exporting each method as `export const GET = withApi({ surface, handler })`; the handler parses with `parseOrThrow` and `parsePagination`, then calls a service with `principal`.
3. Add its `RouteSpec` (method, OpenAPI path with `{param}`, surface, summary, `query`, `body`, `responses`, `errors`) to `apiRoutes` in `lib/api/routes.ts`. `routes.test.ts` fails when a route file has no entry.
4. Test the handler for the identities listed in [testing.md](testing.md), with `createTestAuth` from `@annex-hq/auth/testing`.

## Tests

`lib/api/with-api.test.ts` (the helper and the error mapping), `pagination.test.ts`, `openapi.test.ts` (validity as OpenAPI 3.1), `routes.test.ts` (every route file is wrapped and declared) and `app/api/openapi.json/route.test.ts` (real tokens on `createTestDb`: valid, unknown, deactivated owner, cookie only). `app/api/consult/consult.feature.test.ts` runs the consult acceptance scenarios on the consult route handlers (see [testing.md](testing.md)).
