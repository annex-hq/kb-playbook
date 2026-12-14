## Worktree setup

`agent-setup.json` names the commands that prepare a worktree (`setup`) and check what the
project needs (`check`). Run `setup` in every new worktree, manual sessions included. Run
`check` once before starting a piece of work, not in the worktrees created while doing it. A
change that adds a variable, an access or an install step updates these commands in the same
change.

## Layers

Layers: `apps/*` import only `knowledge` and `auth`; only `packages/knowledge` and `packages/auth` call the database; `packages/database` holds schema, `getDb()` and migrations, no product rule; `apps/web` never imports `@annex-hq/database`.

## Documentation

A change that alters behaviour, structure, commands or a decision updates the documents in `docs/` that describe it, and `docs/README.md`, in the same change. Durable documentation states the present.

## Commands

Node comes from `.nvmrc`; pnpm from `corepack enable`.

- Install: `scripts/setup` (dependencies with `pnpm install --frozen-lockfile`, then the agent tooling with `agent-deck install --frozen`).
- Run: `pnpm --filter @annex-hq/web dev`.
- Check: `pnpm lint`, `pnpm typecheck`, `pnpm test`.
- Build: `pnpm build`.

## Documentation location

`docs/` holds the project documentation; `docs/README.md` indexes it.

## Agent tooling

Agent plugins, skills, agents and MCP servers are declared in the `@toolmesh/agent-deck` configuration (`ai-plugin.json`) and pinned in its lockfile (`ai-plugin.lock.json`); none is installed outside it. Instructions to agents live in `AGENTS.md` or `CLAUDE.md`.

<!-- agent-deck:skills:start -->
## Skills

- **Code change.** If the `doc-sync` skill is available, follow it in the same task to bring the project's documentation up to date with what changed. Do not wait for a separate request to update the documentation.
- **Branch.** If the `branch-name` skill is available, follow it when naming or creating a branch.
- **Changelog.** If the `changelog` skill is available, follow it when updating `CHANGELOG.md` or cutting a release.
- **Commit.** If the `commit` skill is available, follow it when committing. Commit only when the user asks.
- **Pull request.** If the `pr-description` skill is available, follow it when opening a pull request.

<!-- agent-deck:skills:end -->
