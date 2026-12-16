# Runbook

Operating the production deployment and its database. There is no on-call: the backup is Neon's point-in-time restore, played by the owner.

## Backup

| Item                         | Value                                                  |
| ---------------------------- | ------------------------------------------------------ |
| Neon plan                    | Free (`free_v3`)                                       |
| Point-in-time restore window | 6 hours (`history_retention_seconds: 21600`)           |
| Source of these values       | The Neon project `kb-playbook`, read with the Neon CLI |

Data older than 6 hours cannot be restored: a deletion noticed later is lost. A change of plan changes the window; update this table in the same change.

## Who restores

The owner of the project (the repository owner). Nothing is automated and nothing alerts: a restore starts when someone notices damage.

## Restore

1. Pick the instant to restore, in UTC, inside the window (before the damage).
2. Create a branch of the Neon project at that instant, without touching the production branch:
   `neon branches create --project-id <project id> --name restore-<date> --parent <instant, ISO 8601 UTC>`. A timestamp parent is taken from the default branch of the project, which is the production branch.
3. Read its connection string: `neon connection-string restore-<date> --project-id <project id>`.
4. Verify the branch: `pnpm --filter database verify-restore -- <connection string>`. It exits non-zero, with the problems on stderr, when the migration journal differs from the repository's files or a table of the `public` schema is not readable.
5. Check by hand the data that was damaged, and that an admin can sign in (see below).
6. Switch production to the branch: set `DATABASE_URL` of the Production environment in Vercel to the branch connection string (each Neon branch has its own endpoint), then redeploy. Optionally make the branch the project's default branch in Neon.
7. Keep the damaged branch until the restore is confirmed, then delete it. Log the restore in "Restore drill log" when it was a drill.

## Checks after a restore

- `verify-restore` exits 0: the migration journal matches the repository and every table is readable.
- An admin signs in on the deployment that uses the restored database.
- The data that motivated the restore is back.

## Restore drill log

A drill is played once, before the first real entry. Each line: date, restore instant, result of `verify-restore`, admin sign-in, who played it.

| Date       | Restore instant      | `verify-restore` | Admin sign-in | Played by      |
| ---------- | -------------------- | ---------------- | ------------- | -------------- |
| 2026-12-16 | 2026-12-16T10:00:00Z | exit 0           | OK            | Julien La Vinh |

## Promote to production

Production changes only when `production` is fast-forwarded to a commit of `main`.

1. Check the commit on staging (the deployment of `main`): the migrations applied, the feature works.
2. `git fetch origin && git push origin <sha>:production`. The push is refused when `<sha>` is not a descendant of `production`: nothing is forced. The Vercel build of `production` applies the migrations to the production database, then deploys.

## Roll back

Migrations only add, so the previous code runs on the migrated schema.

1. In Vercel, promote the previous production deployment (Instant Rollback, or `vercel rollback`). Production serves it at once.
2. Fix forward: revert the faulty commit on `main` through a pull request, check it on staging, then promote it as above. `production` is never reset.
3. For damaged data, restore the database as described above.
