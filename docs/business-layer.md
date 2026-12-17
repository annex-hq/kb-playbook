# Business layer

The interface, the API and the MCP server are three channels onto one business layer: `packages/knowledge` and `packages/auth`. Visibility, permissions and history are applied there, once.

## Rule

Every service function of `packages/knowledge` and `packages/auth` takes the `Principal` as its first argument and decides on it. No function reads identity from a global or from a request object. Channels (interface, API, MCP) resolve the principal once per request and pass it down; they never apply rights themselves.

## Principal

Defined in `packages/auth/src/principal.ts`, pure types and helpers with no database:

- `{ kind: "anonymous" }`: no identity (`anonymous` is the shared value);
- `{ kind: "member", member, credential, impersonatorId? }`:
  - `member`: `userId`, `displayName`, `profile` (`member` | `admin`);
  - `credential`: `{ kind: "session", sessionHash }`, where `sessionHash` identifies the stored session, or `{ kind: "token", scope }` with `scope` `full_access` | `read_only`;
  - `impersonatorId`: the admin's user id when an admin acts as the member.

`requireMember(principal)` returns the member, or throws `AuthenticationError` for anonymous.

`requireSession(principal)` returns the member of a session: it also throws `ForbiddenError` for an API token of any scope. The services that manage tokens or the member's own account call it. `requireSessionHash(principal)` refuses the same principals and returns the `sessionHash`.

`requireAdmin(principal)` returns the member of an `admin`. It throws `AuthenticationError` for anonymous and `ForbiddenError` for any other profile and for a `read_only` token, whoever owns it. Every admin service calls it first.

## Errors

`AuthenticationError` and `ForbiddenError` (`packages/auth/src/errors.ts`) are what services throw. Each channel maps them: `AuthenticationError` to 401, `ForbiddenError` to 403. The API's mapping, with the other typed errors (`NotFoundError`, `ValidationError`, `ConflictError`), is in [api.md](api.md).
