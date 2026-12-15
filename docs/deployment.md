# Deployment

One deployment serves the interface, the API and the MCP server: Vercel (project Root Directory `apps/web`) with Neon Postgres.

## Branches and environments

Two long-lived branches, no `develop`. Pull requests target `main`.

| Environment | Deploys from                       | Vercel environment      | Database                                                            |
| ----------- | ---------------------------------- | ----------------------- | ------------------------------------------------------------------- |
| Production  | `production`                       | Production              | The Neon production project                                         |
| Staging     | `main`                             | Preview (branch `main`) | The default branch of the Neon staging project                      |
| PR preview  | the pull request, by `preview.yml` | Preview                 | A Neon branch `preview/pr-<number>` of the staging project          |
| Local       | `pnpm ... dev` / `build`           | none                    | any, set in `.env.local` (see [configuration.md](configuration.md)) |

- A merge into `main` updates staging only. `production` moves only by fast-forward to a commit of `main` already checked on staging (see [runbook.md](runbook.md)).
- Staging has its own Neon project, so a preview database, derived from staging, is never derived from production.
- Staging and production are told apart from pull request previews by `VERCEL_ENV` and `VERCEL_GIT_COMMIT_REF` (`apps/web/src/env.ts`): `SETUP_SECRET` is required where `VERCEL_ENV=production`, or `VERCEL_ENV=preview` and the branch is `main`.
- `git.deploymentEnabled` in `apps/web/vercel.json` lets the Vercel Git integration deploy `main` and `production` only; every other branch is deployed by the preview workflow.

## Build

The build command is in `apps/web/vercel.json`: `pnpm --filter @annex-hq/database migrate` applies the pending migrations of the environment's `DATABASE_URL`, then `pnpm build` runs `next build`. A failing migration fails the build, so Vercel keeps serving the previous deployment. A migration reaches production only after it ran on a preview database and on staging. Local builds do not use this command and touch no database.

## Previews

`.github/workflows/preview.yml` runs on pull requests to `main` from this repository:

- opened, reopened, updated or marked ready for review, and not a draft: it creates (or reuses) the Neon branch `preview/pr-<number>` of the staging project, runs `vercel deploy` with its URL as `DATABASE_URL` and the alias `https://<VERCEL_PROJECT_NAME>-pr-<number>.vercel.app` as `APP_URL` (build and runtime variables), sets that alias on the deployment and comments the URL on the pull request. The build applies the migrations to the branch.
- closed: it deletes the Neon branch and removes the alias.
- A draft pull request, or one from a fork (no secrets), gets no preview.

GitHub secrets: `NEON_API_KEY`, `VERCEL_TOKEN`. GitHub variables: `NEON_PROJECT_ID` (the staging project), `VERCEL_TEAM_ID`, `VERCEL_PROJECT_ID`, `VERCEL_PROJECT_NAME`.

## Variables

`.env.example` is the reference for the variables. A ticket that adds a variable also enters it in Vercel for the environments that need it.

| Environment | `DATABASE_URL`                 | `APP_URL`                      | `SETUP_SECRET`                            |
| ----------- | ------------------------------ | ------------------------------ | ----------------------------------------- |
| Production  | Vercel, Production             | Vercel, Production             | Vercel, Production (required)             |
| Staging     | Vercel, Preview, branch `main` | Vercel, Preview, branch `main` | Vercel, Preview, branch `main` (required) |
| PR preview  | passed by `preview.yml`        | passed by `preview.yml`        | none                                      |

## Setup actions

Done once, by the owner, before the first deployment of this model:

1. Create the Neon project for staging (default branch: the staging database, database `neondb` and role `neondb_owner`, the defaults of the preview workflow; no copy of production data).
2. In Vercel, set the production branch to `production`; register the staging `DATABASE_URL`, `APP_URL` and `SETUP_SECRET` for the `main` branch of the Preview environment; keep the production values in the Production environment only.
3. In GitHub, create `production` from `main` (`git push origin main:production`) and forbid force pushes and deletions on `main` and `production`.
4. In GitHub, add the secrets and variables of the previews section.

## Scheduled routes

Scheduled routes, if any, live under `/api/cron/*` and require `Authorization: Bearer $CRON_SECRET`.

## Reproducing a Vercel build locally

A failing Vercel build is reproduced locally before it is fixed. From `apps/web`, with the variables of the environment under test in the shell:

```sh
DATABASE_URL=<postgres url> APP_URL=<url> sh -c "$(node -p 'require("./vercel.json").buildCommand')"
```

Use a scratch database: the command applies the migrations. Add `VERCEL_ENV=production` (or `VERCEL_ENV=preview VERCEL_GIT_COMMIT_REF=main` for staging) and `SETUP_SECRET` to reproduce the validation of those environments.
