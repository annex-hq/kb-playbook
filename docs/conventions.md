# Conventions

## Commits

Commit subjects follow [Conventional Commits](https://www.conventionalcommits.org/): `<type>(scope)?: description`, with type one of `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `build`, `ci`, `perf`, `style`, `revert`. Generated `Merge …` and `Revert …` subjects pass. The `commit-msg` hook runs `scripts/check-commit-msg.mjs` and rejects any other subject.

## Branches

Branch names start with `feat/`, `fix/` or `chore/`, then a short name.

## Dependencies

- Versions are exact: no `^` or `~` in any `package.json`; `pnpm check:versions` fails on one. `workspace:*` links are allowed.
- `pnpm-lock.yaml` is committed. CI and worktree setup install with `--frozen-lockfile`.
- pnpm's release-age policy rejects versions published less than a day ago: pick an older version rather than excluding a package.
- Lifecycle scripts of dependencies are off by default (`allowBuilds` in `pnpm-workspace.yaml`).

## Code quality

- TypeScript is strict in every package: each `tsconfig.json` extends `tsconfig.base.json` (`strict`, so no implicit `any`). `pnpm typecheck` runs it through Turborepo.
- Biome (`biome.json`) is the only linter and formatter. `pnpm lint` runs `biome ci .` and the repository checks; `pnpm format` applies Biome's fixes.
- The Biome rule `style/noProcessEnv` is an error: `process.env` is read only in a configuration module (`apps/web/src/env.ts`, `packages/database/src/env.ts`), which `biome.json` exempts for themselves alone.

## Git hooks

Lefthook (`lefthook.yml`) installs the hooks on `pnpm install` (`prepare` script):

- `pre-commit`: `biome check --staged` (format and lint of the staged files);
- `commit-msg`: the Conventional Commits check above.
