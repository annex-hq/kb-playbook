# MCP server

Agents consult and manage the knowledge through an MCP server served in-process by `apps/web` (no HTTP call to `/api`), with the official TypeScript SDK (`@modelcontextprotocol/sdk`, exact version) over stateless Streamable HTTP: one server and one transport per request, JSON responses, no session.

## Surfaces

| Path           | Tools                                                             |
| -------------- | ----------------------------------------------------------------- |
| `/mcp/consult` | `read` tools only, whatever the token.                            |
| `/mcp/manage`  | `read` tools, plus `write` tools when the token is `full_access`. |

Any other surface answers 404. Only `POST` is served.

## Authentication

Bearer token only: `Authorization: Bearer <token>`, resolved once per request by `requirePrincipal({ surface: "mcp", ... })` (`packages/auth`, see [authentication.md](authentication.md)). The session cookie is never read. The route answers:

- `401` with `WWW-Authenticate: Bearer` for a missing, unknown, revoked or malformed token, before any tool is listed;
- `429` with `Retry-After` when failed bearers from one client exceed the limit (see [security.md](security.md)).

The principal is resolved before the server is built: `buildServer({ surface, principal })` registers only the tools that surface and principal may use, and throws `AuthenticationError` for the anonymous principal.

## Tools

`apps/web/src/lib/mcp/registry.ts` holds the registry. A feature adds a tool by declaring it and registering it in `apps/web/src/lib/mcp/index.ts`:

```ts
registerTool({
  surface: "manage", // "consult", "manage" or both in an array
  name: "create_entry",
  scope: "write", // "read" or "write"
  schema: { title: z.string() }, // zod fields of the input
  handler: (principal, input) => createEntry(principal, input), // result serialised as JSON text
});
```

A tool is registered for a request only if its surface matches and, for a `write` tool, the surface is `manage` and the credential is a `full_access` token. The handler receives the member principal and passes it to the services, which apply the rights ([business-layer.md](business-layer.md)); the channel applies none. `registerTool` refuses a second tool of the same name on a shared surface and returns a function that unregisters the tool (tests use it).

`whoami` (both surfaces, `read`) returns `{ displayName, scope }` of the token in use, never the login. It proves the stack; a later feature keeps or removes it.

Consult (and manage, as read tools): `list_entries`, `get_entry`, `list_categories`, plus `whoami`. Same payloads as the consult API. Typed errors become `isError` with `{ error: { code, message, fields? } }`.

## Connecting a client

Create a personal API token on the Account screen (see [authentication.md](authentication.md)), then configure the MCP client with the URL of the surface and the bearer header:

```json
{
  "mcpServers": {
    "knowledge-consult": {
      "type": "http",
      "url": "https://<deployment>/mcp/consult",
      "headers": { "Authorization": "Bearer <token>" }
    },
    "knowledge-manage": {
      "type": "http",
      "url": "https://<deployment>/mcp/manage",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}
```

A `read_only` token lists no write tool on `/mcp/manage`.

## Tests

`apps/web/src/lib/mcp/registry.test.ts` drives `buildServer` with an SDK client on `InMemoryTransport` (`whoami` on both surfaces, write tools hidden or shown by surface and scope, with fake tools). `consult.feature.test.ts` runs the consult acceptance scenarios on the read tools through `InMemoryTransport`. `apps/web/src/app/mcp/[surface]/route.test.ts` calls the route handler: 401 without a token and with a cookie alone, 404, 429, and an SDK client over Streamable HTTP listing and calling `whoami`. The route test replaces `requirePrincipal` with a fake that follows its contract (bearer only on `mcp`); the real one is covered in `packages/auth`. See [testing.md](testing.md).
