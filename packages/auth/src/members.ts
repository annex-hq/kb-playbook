import { authCredentials, authEvents, users } from "@annex-hq/database";
import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { ForbiddenError, NotFoundError } from "./errors.ts";
import { UUID_PATTERN } from "./invitations.ts";
import type { Principal, Profile } from "./principal.ts";
import { requireAdmin } from "./principal.ts";

export type MemberSummary = {
  userId: string;
  displayName: string;
  profile: Profile;
  createdAt: Date;
  active: boolean;
};

/**
 * Serializes, until the end of the transaction, the creation of the first admin and every change of
 * who is active.
 */
export async function lockAccounts(db: Pick<PgDatabase<PgQueryResultHKT>, "execute">) {
  await db.execute(sql`select pg_advisory_xact_lock(hashtext('create-first-admin'))`);
}

/**
 * Keeps the password of a member unchanged until the end of the transaction and returns its hash.
 * `changePassword` rewrites this row before it revokes: what a transaction inserts under this lock
 * is either refused by its own check or seen by the revocation.
 */
export async function lockPassword(
  db: Pick<PgDatabase<PgQueryResultHKT>, "select">,
  userId: string,
): Promise<string | undefined> {
  const [row] = await db
    .select({ passwordHash: authCredentials.passwordHash })
    .from(authCredentials)
    .where(eq(authCredentials.userId, userId))
    .for("share");
  return row?.passwordHash;
}

type Dependencies = {
  db: PgDatabase<PgQueryResultHKT>;
  clock: () => Date;
};

export function createMembers({ db, clock }: Dependencies) {
  /** Every account, active first, each group by display name ignoring case. Never a login. */
  async function listMembers(principal: Principal): Promise<MemberSummary[]> {
    requireAdmin(principal);
    const rows = await db
      .select({
        userId: users.id,
        displayName: users.displayName,
        profile: users.profile,
        createdAt: users.createdAt,
        active: users.active,
      })
      .from(users);
    // Not in SQL: the order of accented names would depend on the collation of the database.
    return rows.sort(
      (a, b) =>
        Number(b.active) - Number(a.active) || a.displayName.localeCompare(b.displayName, "en"),
    );
  }

  async function setActive(principal: Principal, userId: string, active: boolean): Promise<void> {
    const admin = requireAdmin(principal);
    // The database refuses to compare a uuid column with anything else.
    if (!UUID_PATTERN.test(userId)) throw new NotFoundError();
    await db.transaction(async (tx) => {
      await lockAccounts(tx);
      // Read again under the lock: the actor may have been deactivated since the principal was resolved.
      const [actor] = await tx
        .select({ id: users.id, profile: users.profile, active: users.active })
        .from(users)
        .where(eq(users.id, admin.userId));
      if (!actor?.active || actor.profile !== "admin") throw new ForbiddenError();
      const [target] = await tx
        .select({ id: users.id, active: users.active })
        .from(users)
        .where(eq(users.id, userId));
      if (!target) throw new NotFoundError();
      // The stored ids: the input may write the same uuid in another case.
      if (target.id === actor.id) throw new ForbiddenError();
      if (target.active === active) return;
      await tx.update(users).set({ active }).where(eq(users.id, target.id));
      await tx.insert(authEvents).values({
        kind: active ? "member_reactivated" : "member_deactivated",
        userId: target.id,
        createdAt: clock(),
      });
    });
  }

  /** Deletes and revokes nothing: an inactive user is refused by sign-in, sessions and tokens. */
  const deactivateMember = (principal: Principal, input: { userId: string }) =>
    setActive(principal, input.userId, false);

  const reactivateMember = (principal: Principal, input: { userId: string }) =>
    setActive(principal, input.userId, true);

  return { listMembers, deactivateMember, reactivateMember };
}
