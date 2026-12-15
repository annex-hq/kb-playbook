# Authentication

Self-hosted: opaque sessions in the database, a password hashed with argon2id, no third-party service. The decision and its deviations from the playbook practice are in [adr/0001-authentication.md](adr/0001-authentication.md). The code is in `packages/auth/src`; the tables are in `packages/database` (migrations `0002_authentication` and `0003_api_tokens`).

## Tables

| Table              | Content                                                                                                                                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`            | `id`, `display_name` (1 to 60 characters, trimmed, unique ignoring case), `profile` (`member` or `admin`), `active`, `created_at`. No login and no secret: the product knows a user by identifier and display name only.                                      |
| `auth_credentials` | `user_id` (primary key, cascade), `login` (3 to 40 characters among `a-z`, `0-9`, `.`, `_`, `-`, unique), `password_hash` (argon2id).                                                                                                                         |
| `auth_sessions`    | `token_hash` (primary key: SHA-256 as 64 hex characters of the cookie token), `user_id` (cascade), `expires_at`, `created_at`. Revoking a session deletes its row.                                                                                            |
| `auth_tokens`      | Personal API tokens: `id`, `user_id` (cascade), `name` (1 to 60 characters, trimmed), `scope` (`full_access` or `read_only`), `token_hash` (unique, SHA-256 as 64 hex characters), `created_at`, `last_used_at`, `revoked_at`. A revoked token keeps its row. |
| `auth_events`      | Journal: `kind`, `user_id` (no foreign key), `created_at`. No secret. Kinds: `first_admin_created`, `setup_secret_rejected`, `signed_in`, `sign_in_failed`, `signed_out`, `token_created`, `token_revoked`.                                                   |

SQL `CHECK` and unique constraints protect `profile`, the token `scope`, name and hash format, `login`, the display name format and its case-insensitive uniqueness (`users_display_name_unique` on `lower(display_name)`), and the session hash format. The services check the same rules first and answer with a `ValidationError`.

## Services

All take the `Principal` first, except `resolvePrincipal`, which produces it. `createAuth({ db, limit, setupSecret, clock })` builds them on any database; `packages/auth` exports them bound to `getDb()`, the application rate limiter and `SETUP_SECRET`.

| Service                                                                      | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createFirstAdmin(principal, { setupSecret, login, displayName, password })` | Answers `NotFoundError` as soon as any account exists, without counting an attempt; otherwise counts one attempt (`setup-secret` key). A wrong or missing deployment secret (constant-time comparison on SHA-256 of both sides) writes `setup_secret_rejected` and throws `ForbiddenError`; nothing is created. Otherwise creates an `admin`, its credentials and the `first_admin_created` event in one transaction under an advisory lock, so that two concurrent calls create one account. |
| `signInWithPassword(principal, { login, password })`                         | Counts one attempt (`sign-in:<login>` key), verifies the argon2id hash and opens a session. An unknown login, a wrong password and a deactivated member all throw `InvalidCredentialsError` ("Login or password is incorrect"); one verification is always performed so that the response time does not tell which case it was.                                                                                                                                                               |
| `createSession(principal, { userId })`                                       | Opens a session for an active `userId` (`NotFoundError` otherwise): a member for themselves, an `admin` for anyone. Sign-in and first-admin creation open theirs directly.                                                                                                                                                                                                                                                                                                                    |
| `revokeSession(principal, { token })`                                        | Deletes the caller's own session of that token and journals `signed_out`.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `resolvePrincipal({ cookie, authorization, clientKey })`                     | The principal of a request. With an `Authorization` header only it counts and the cookie is ignored (see Tokens). Without one, the member principal (`credential: { kind: "session" }`) of a valid session cookie; anonymous for a missing, unknown, expired or revoked session and for a deactivated member.                                                                                                                                                                                 |
| `requirePrincipal({ surface, cookie, authorization, clientKey })`            | The member principal of a request, or `AuthenticationError` (401 for channels). `surface` is `interface`, `api` or `mcp`; on `api` and `mcp` the cookie is never read. Route handlers call it once and pass the principal to the services.                                                                                                                                                                                                                                                    |
| `createToken(principal, { name, scope })`                                    | A member signed in through a session creates a token for themselves and gets its plaintext, once. A token principal gets `ForbiddenError`. Journals `token_created`.                                                                                                                                                                                                                                                                                                                          |
| `listTokens(principal)`                                                      | The caller's own tokens, newest first, revoked ones included: id, name, scope, dates. Never a hash or the plaintext.                                                                                                                                                                                                                                                                                                                                                                          |
| `revokeToken(principal, { id })`                                             | Revokes one of the caller's tokens (`NotFoundError` for another's); revoking again changes nothing. A token principal gets `ForbiddenError`. Journals `token_revoked`.                                                                                                                                                                                                                                                                                                                        |

## Sessions and cookie

The token is 32 random bytes as base64url. Only its SHA-256 is stored: a database leak gives no usable cookie. A session lasts `SESSION_LIFETIME_SECONDS` (7 days). `sessionCookie(session, { production })` gives the cookie `session`: `httpOnly`, `sameSite=lax`, `path=/`, `secure` in production. There is no session JWT.

## Tokens

A personal API token lets a member's tools call the API and the MCP with that member's rights. Its format is `kb_` followed by 32 random bytes as base64url (43 characters). The plaintext is returned by `createToken` and nowhere else; only its SHA-256 is stored, so a database leak gives no usable token. The `scope` is `full_access` or `read_only`; the entry features enforce `read_only`, `packages/auth` only carries it in `credential: { kind: "token", scope }`. A token cannot create or revoke tokens.

`resolvePrincipal` reads `Authorization: Bearer <token>` (scheme in any case, one token, nothing else):

- A valid token gives its owner as a member principal with credential `token` and its scope, and sets `last_used_at`.
- A revoked, unknown or malformed token, a header that is not a single `Bearer` token and a deactivated owner give anonymous.
- When a header is supplied, the cookie is ignored: an invalid bearer with a valid cookie is anonymous. `requirePrincipal` never reads the cookie on `api` and `mcp`.
- Every failed bearer counts against `bearer:<clientKey>` (the channel passes the client address). `BEARER_FAILURE_LIMIT` is 10 failures per 15 minutes; the next one throws `RateLimitedError`. Valid tokens are not counted. A call without `clientKey` shares one `unknown` key.

## Rules

- Password: at least 12 characters (`PASSWORD_MIN_LENGTH`), no composition rule. argon2id with 19 MiB, 2 passes, 1 lane.
- Rate limit: `ATTEMPT_LIMIT` is 5 attempts per 15 minutes, per login for sign-in and for the setup secret check. Every call counts, successful or not, and the limiter is called before the credential is checked; a refused call throws `RateLimitedError` carrying `retryAfterSeconds`. See [security.md](security.md).
- `SETUP_SECRET`: at least 24 characters, required when `VERCEL_ENV=production`, declared in `apps/web/src/env.ts` and `packages/auth/src/env.ts`. See [configuration.md](configuration.md).

## Errors

`AuthenticationError` (401), `InvalidCredentialsError` (a 401), `ForbiddenError` (403), `NotFoundError` (404), `ValidationError` (safe to show; carries the invalid `fields` when known; 400 on the interface, 422 on the API), `RateLimitedError` (429 with `Retry-After`). Channels map them; the services never decide a status.

## Tests

`packages/auth/src/service.test.ts` runs the session services and `tokens.test.ts` the token services and the bearer resolution on `createTestDb` with a controlled clock; `env.test.ts` covers `SETUP_SECRET`. See [testing.md](testing.md).
