# Continuous integration

`.github/workflows/check.yml` runs on every pull request to `main` and on every push to `main`. A newer run on the same ref cancels the one in progress (`concurrency` per ref).

## Steps

1. `actions/checkout`, `pnpm/action-setup` (pnpm version read from `packageManager` in `package.json`), `actions/setup-node` (Node version read from `.nvmrc`, pnpm cache).
2. `pnpm install --frozen-lockfile`
3. `pnpm test`
4. `pnpm typecheck`
5. `pnpm lint` (`biome ci .` and the repository checks)

A failing test, a type error or a lint error fails the workflow.

## Rules

- No secret: the workflow has read-only `contents` permission and needs no environment variable.
- The Node and pnpm versions are never written in the workflow.
- Actions are pinned by major version and bumped through Renovate ([dependencies.md](dependencies.md)).
- `pnpm build` and end-to-end tests are not in CI. Deployment, accessibility and performance thresholds are out of scope.
- Pull requests use `.github/pull_request_template.md`; issues use the templates in `.github/ISSUE_TEMPLATE/`.
