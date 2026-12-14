# Deployment

One deployment serves the interface, the API and the MCP server: Vercel (project Root Directory `apps/web`) with Neon Postgres. Production deploys from `main`.

## Build

The build command is in `apps/web/vercel.json`: when `VERCEL_ENV=production`, `pnpm --filter @annex-hq/database migrate` applies the pending migrations, then `pnpm build` runs `next build`. A failing migration fails the build, so Vercel keeps serving the previous deployment. Previews and local builds (`VERCEL_ENV` unset) touch no database.

## Environments

| Environment | Trigger                  | Database | Variables                                                              |
| ----------- | ------------------------ | -------- | ---------------------------------------------------------------------- |
| Production  | merge to `main`          | Neon     | `DATABASE_URL`, `APP_URL`, entered in Vercel (Production)              |
| Preview     | pull request             | none     | none: `apps/web/src/env.ts` skips validation when `VERCEL_ENV=preview` |
| Local       | `pnpm ... dev` / `build` | any      | `.env.local` (see [configuration.md](configuration.md))                |

`.env.example` is the reference for the variables. A ticket that adds a variable also enters it in Vercel for the environments that need it.

## Scheduled routes

Scheduled routes, if any, live under `/api/cron/*` and require `Authorization: Bearer $CRON_SECRET`.

## Reproducing a Vercel build locally

A failing Vercel build is reproduced locally before it is fixed. From `apps/web`, with the variables of the environment under test in the shell:

```sh
VERCEL_ENV=production DATABASE_URL=<postgres url> APP_URL=<url> sh -c "$(node -p 'require("./vercel.json").buildCommand')"
```

Use a scratch database for `production`: it applies the migrations. Without `VERCEL_ENV` (local build) or with `VERCEL_ENV=preview` and no variable, the command touches no database.
