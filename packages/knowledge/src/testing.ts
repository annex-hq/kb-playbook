import type { MemberPrincipal, Profile } from "@annex-hq/auth";
import { sessionPrincipal } from "@annex-hq/auth/testing";
import { users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { eq } from "drizzle-orm";
import { createKnowledge } from "./service.ts";

/**
 * The knowledge services on an in-memory PGlite database with the real migrations, with helpers to
 * create, rename and deactivate members of that database. `db` serves the tests of this package;
 * channel tests do not reach it. `reset()` empties every table.
 */
export async function createTestKnowledge(options: { clock?: () => Date } = {}) {
  const { db, reset, close } = await createTestDb();
  const knowledge = createKnowledge({ db, ...options });

  async function newMember(
    displayName: string,
    profile: Profile = "member",
  ): Promise<MemberPrincipal> {
    const [user] = await db
      .insert(users)
      .values({ displayName, profile })
      .returning({ id: users.id });
    if (!user) throw new Error("no user");
    return sessionPrincipal(db, { userId: user.id, displayName, profile });
  }

  async function rename(userId: string, displayName: string) {
    await db.update(users).set({ displayName }).where(eq(users.id, userId));
  }

  async function deactivate(userId: string) {
    await db.update(users).set({ active: false }).where(eq(users.id, userId));
  }

  return { knowledge, db, newMember, rename, deactivate, reset, close };
}
