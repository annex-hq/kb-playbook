# Dependency updates

Renovate (`renovate.json`) opens the dependency update pull requests.

## Configuration

- Exact versions: `rangeStrategy: pin` writes `1.2.3`, never `^1.2.3` (see [conventions.md](conventions.md)).
- The pnpm lockfile is maintained: version updates change `pnpm-lock.yaml`, and `lockFileMaintenance` refreshes it.
- GitHub Actions stay on a major tag (`actions/checkout@v4`) and are bumped by major version, not pinned to a digest.
- Cadence: weekly, before 06:00 UTC on Monday (`schedule` in `renovate.json`).
- Minor and patch updates of npm dependencies share one pull request, "non-major dependencies"; a major update has its own pull request.
- `automerge` is off: every update is merged by a person.

## Owner and merge rule

The repository owner reviews the update pull requests. An update merges only when the `check.yml` workflow is green on its pull request ([ci.md](ci.md)).

## Installation

Renovate runs through the Renovate GitHub app. Installing the app on the repository is the owner's step: until it is installed no update pull request is opened. Once installed, each update pull request runs `check.yml` like any other.

## Validation

`npx --package renovate renovate-config-validator renovate.json` checks the configuration.
