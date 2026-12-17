import { authEvents, settings } from "@annex-hq/database";
import { eq, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { ValidationError } from "./errors.ts";
import type { Principal } from "./principal.ts";
import { requireAdmin } from "./principal.ts";

export const DEFAULT_INVITATION_VALIDITY_DAYS = 3;
export const INVITATION_VALIDITY_MAX_DAYS = 30;
const INVITATION_VALIDITY_KEY = "invitation_validity_days";

type Database = PgDatabase<PgQueryResultHKT>;

/** The days a new invitation link stays valid. No rights: the services that need it check theirs. */
export async function readInvitationValidityDays(db: Pick<Database, "select">): Promise<number> {
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, INVITATION_VALIDITY_KEY));
  return typeof row?.value === "number" ? row.value : DEFAULT_INVITATION_VALIDITY_DAYS;
}

type Dependencies = {
  db: Database;
  clock: () => Date;
};

export function createSettings({ db, clock }: Dependencies) {
  async function getInvitationValidityDays(principal: Principal): Promise<number> {
    requireAdmin(principal);
    return readInvitationValidityDays(db);
  }

  /** Applies to the invitations created afterwards. The value already in place writes nothing. */
  async function setInvitationValidityDays(
    principal: Principal,
    input: { days: number },
  ): Promise<void> {
    const admin = requireAdmin(principal);
    const { days } = input;
    if (!Number.isInteger(days) || days < 1 || days > INVITATION_VALIDITY_MAX_DAYS) {
      throw new ValidationError(
        `The validity must be 1 to ${INVITATION_VALIDITY_MAX_DAYS} whole days`,
        ["days"],
      );
    }
    await db.transaction(async (tx) => {
      if ((await readInvitationValidityDays(tx)) === days) return;
      // Of two admins saving the same value at once, only the one that changes the row journals it.
      const changed = await tx
        .insert(settings)
        .values({ key: INVITATION_VALIDITY_KEY, value: days })
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: days },
          setWhere: sql`${settings.value} is distinct from excluded.value`,
        })
        .returning({ key: settings.key });
      if (changed.length === 0) return;
      await tx.insert(authEvents).values({
        kind: "invitation_validity_changed",
        userId: admin.userId,
        createdAt: clock(),
      });
    });
  }

  return { getInvitationValidityDays, setInvitationValidityDays };
}
