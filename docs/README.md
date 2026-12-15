# Documentation

Index of `docs/`. Every file in this folder is listed here, one line each; `pnpm check:docs` fails when one is missing.

- [api.md](api.md): the REST API conventions (surfaces, bearer-only authentication, `withApi`, error table, pagination), the OpenAPI specification and how to add a route.
- [architecture.md](architecture.md): monorepo structure, layer rules and the checks that enforce them.
- [adr/README.md](adr/README.md): index of the architecture decision records.
- [authentication.md](authentication.md): the authentication tables and services (sessions, sign-in, first admin, personal API tokens and bearer authentication), the setup, sign-in and sign-out screens and the page guard, the cookie, the rate limit and the errors.
- [business-layer.md](business-layer.md): the `Principal` every service receives first, `requireMember` and the authentication and forbidden errors.
- [ci.md](ci.md): the GitHub Actions workflow, what it runs and the rules it follows.
- [configuration.md](configuration.md): deployment variables (`env.ts`, `.env.example`, `turbo.json`) and application settings.
- [conventions.md](conventions.md): commits, branches, exact dependency versions, code quality gates and git hooks.
- [dependencies.md](dependencies.md): Renovate cadence, the owner who reviews update pull requests and the merge rule.
- [deployment.md](deployment.md): Vercel and Neon hosting, the build command, variables per environment and how to reproduce a Vercel build locally.
- [design-system.md](design-system.md): Tailwind tokens (colour roles, light and dark themes, contrast), the base components and the rule "role tokens only".
- [interface-standards.md](interface-standards.md): accessibility, performance, SEO, mobile-first and strings standards, and the app shell layout.
- [mcp.md](mcp.md): the MCP server (`/mcp/consult` and `/mcp/manage`), bearer-only authentication, the tool registry and how to connect a client.
- [persistence.md](persistence.md): migrations, `getDb()`, `createTestDb()` and the rules for schema changes.
- [runbook.md](runbook.md): the Neon plan and point-in-time restore window, how to restore, the `verify-restore` check and the restore drill log.
- [security.md](security.md): security headers sent on every response and the rate limiter usage rule.
- [testing.md](testing.md): test levels, Vitest setup, the PGlite test database, the privacy and history test matrix and the rules `pnpm check:tests` enforces.

## Update rule

A change that alters behaviour, structure, commands or a decision updates the documents that describe it, and this index, in the same change. Durable documentation states the present.
