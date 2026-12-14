# Authentication

Self-hosted: opaque sessions in the database, a password hashed with argon2id, no third-party service. The decision and its deviations from the playbook practice are in [adr/0001-authentication.md](adr/0001-authentication.md). The code is in `packages/auth/src`; the tables are in `packages/database` (migration `0002_authentication`).

## Tables

| Table              | Content                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `users`            | `id`, `display_name` (1 to 60 characters, trimmed, unique ignoring case), `profile` (`member` or `admin`), `active`, `created_at`. No login and no secret: the product knows a user by identifier and display name only. |
| `auth_credentials` | `user_id` (primary key, cascade), `login` (3 to 40 characters among `a-z`, `0-9`, `.`, `_`, `-`, unique), `password_hash` (argon2id).                                                                                    |
| `auth_sessions`    | `token_hash` (primary key: SHA-256 as 64 hex characters of the cookie token), `user_id` (cascade), `expires_at`, `created_at`. Revoking a session deletes its row.                                                       |
| `auth_events`      | Journal: `kind`, `user_id` (no foreign key), `created_at`. No secret. Kinds: `first_admin_created`, `setup_secret_rejected`, `signed_in`, `sign_in_failed`, `signed_out`.                                                |

SQL `CHECK` and unique constraints protect `profile`, `login`, the display name format and its case-insensitive uniqueness (`users_display_name_unique` on `lower(display_name)`), and the session hash format. The services check the same rules first and answer with a `ValidationError`.

## Services

All take the `Principal` first, except `resolvePrincipal`, which produces it. `createAuth({ db, limit, setupSecret, clock })` builds them on any database; `packages/auth` exports them bound to `getDb()`, the application rate limiter and `SETUP_SECRET`.

| Service                                                                      | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createFirstAdmin(principal, { setupSecret, login, displayName, password })` | Answers `NotFoundError` as soon as any account exists, without counting an attempt; otherwise counts one attempt (`setup-secret` key). A wrong or missing deployment secret (constant-time comparison on SHA-256 of both sides) writes `setup_secret_rejected` and throws `ForbiddenError`; nothing is created. Otherwise creates an `admin`, its credentials and the `first_admin_created` event in one transaction under an advisory lock, so that two concurrent calls create one account. |
| `signInWithPassword(principal, { login, password })`                         | Counts one attempt (`sign-in:<login>` key), verifies the argon2id hash and opens a session. An unknown login, a wrong password and a deactivated member all throw `InvalidCredentialsError` ("Login or password is incorrect"); one verification is always performed so that the response time does not tell which case it was.                                                                                                                                                               |
| `createSession(principal, { userId })`                                       | Opens a session for an active `userId` (`NotFoundError` otherwise): a member for themselves, an `admin` for anyone. Sign-in and first-admin creation open theirs directly.                                                                                                                                                                                                                                                                                                                    |
| `revokeSession(principal, { token })`                                        | Deletes the caller's own session of that token and journals `signed_out`.                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `resolvePrincipal({ cookie })`                                               | The member principal (`credential: { kind: "session" }`) of a valid session; the anonymous principal for a missing, unknown, expired or revoked session and for a deactivated member. The cookie is for the interface only.                                                                                                                                                                                                                                                                   |

## Sessions and cookie

The token is 32 random bytes as base64url. Only its SHA-256 is stored: a database leak gives no usable cookie. A session lasts `SESSION_LIFETIME_SECONDS` (7 days). `sessionCookie(session, { production })` gives the cookie `session`: `httpOnly`, `sameSite=lax`, `path=/`, `secure` in production. There is no session JWT.

## Rules

- Password: at least 12 characters (`PASSWORD_MIN_LENGTH`), no composition rule. argon2id with 19 MiB, 2 passes, 1 lane.
- Rate limit: `ATTEMPT_LIMIT` is 5 attempts per 15 minutes, per login for sign-in and for the setup secret check. Every call counts, successful or not, and the limiter is called before the credential is checked; a refused call throws `RateLimitedError` carrying `retryAfterSeconds`. See [security.md](security.md).
- `SETUP_SECRET`: at least 24 characters, required when `VERCEL_ENV=production`, declared in `apps/web/src/env.ts` and `packages/auth/src/env.ts`. See [configuration.md](configuration.md).

## Errors

`AuthenticationError` (401), `InvalidCredentialsError` (a 401), `ForbiddenError` (403), `NotFoundError` (404), `ValidationError` (400, safe to show), `RateLimitedError` (429 with `Retry-After`). Channels map them; the services never decide a status.

## Tests

`packages/auth/src/service.test.ts` runs every service on `createTestDb` with a controlled clock; `env.test.ts` covers `SETUP_SECRET`. See [testing.md](testing.md).
