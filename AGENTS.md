## Worktree setup

`agent-setup.json` names the commands that prepare a worktree (`setup`) and check what the
project needs (`check`). Run `setup` in every new worktree, manual sessions included. Run
`check` once before starting a piece of work, not in the worktrees created while doing it. A
change that adds a variable, an access or an install step updates these commands in the same
change.
