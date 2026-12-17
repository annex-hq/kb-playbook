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
- Biome (`biome.json`) is the only linter and formatter; it skips the generated `pnpm-lock.yaml` and `ai-plugin.lock.json`, and parses the Tailwind directives of the stylesheet (`css.parser.tailwindDirectives`). `pnpm lint` runs `biome ci .` and the repository checks; `pnpm format` applies Biome's fixes.
- The Biome rule `style/noProcessEnv` is an error: `process.env` is read only in a configuration module (`apps/web/src/env.ts`, `packages/database/src/env.ts`), which `biome.json` exempts for themselves alone.

## Git hooks

Lefthook (`lefthook.yml`) installs the hooks on `pnpm install` in a Git checkout (`prepare` script; skipped where there is no repository, as in a preview deployment):

- `pre-commit`: `biome check --staged` (format and lint of the staged files);
- `commit-msg`: the Conventional Commits check above.

## Agent tooling

Agent plugins, skills, agents and MCP servers are declared in `ai-plugin.json` (`@toolmesh/agent-deck`, pinned in `package.json`) and pinned in `ai-plugin.lock.json`; none is installed outside them. `scripts/setup` restores them with `agent-deck install --frozen`, which leaves no diff on a committed lockfile. `.gitignore` carries the block agent-deck manages for the installed copies. Instructions to agents live in `AGENTS.md` and `CLAUDE.md` (which imports `AGENTS.md`).
