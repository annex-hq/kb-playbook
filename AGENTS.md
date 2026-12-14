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
