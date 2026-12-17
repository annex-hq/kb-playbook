import { authSessions, users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { newToken, sha256Hex } from "./crypto.ts";
import type { Member, MemberPrincipal, TokenScope } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createAuth } from "./service.ts";

/** The principal of a session stored for `member`, as their cookie would resolve it. */
export async function sessionPrincipal(
  db: PgDatabase<PgQueryResultHKT>,
  member: Member,
): Promise<MemberPrincipal> {
  const sessionHash = sha256Hex(newToken());
  await db.insert(authSessions).values({
    tokenHash: sessionHash,
    userId: member.userId,
    expiresAt: new Date("2100-01-01T00:00:00Z"),
  });
  return { kind: "member", member, credential: { kind: "session", sessionHash } };
}

/**
 * The authentication services on an in-memory PGlite database with the real migrations, its own
 * rate limiter and `setupSecret`, with helpers to create members and tokens. For the tests of
 * channels (the interface, the API) that must not reach the database themselves. `reset()` empties
 * every table.
 */
export async function createTestAuth(options: { setupSecret?: string } = {}) {
  const { db, reset, close } = await createTestDb();
  const auth = createAuth({ db, limit: createRateLimiter(db), setupSecret: options.setupSecret });

  async function newMember(displayName: string, profile: "member" | "admin" = "member") {
    const [user] = await db
      .insert(users)
      .values({ displayName, profile })
      .returning({ id: users.id });
    if (!user) throw new Error("no user");
    return sessionPrincipal(db, { userId: user.id, displayName, profile });
  }

  /** A new member with a personal API token; returns the plaintext token. */
  async function newMemberWithToken(displayName: string, scope: TokenScope = "full_access") {
    const member = await newMember(displayName);
    const { token } = await auth.createToken(member, { name: "test", scope });
    return { member, token };
  }

  async function deactivate(userId: string) {
    await db.update(users).set({ active: false }).where(eq(users.id, userId));
  }

  return { auth, newMember, newMemberWithToken, deactivate, reset, close };
}
