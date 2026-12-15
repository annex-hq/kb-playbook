import { users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { eq } from "drizzle-orm";
import type { MemberPrincipal, TokenScope } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createAuth } from "./service.ts";

/**
 * The authentication services on an in-memory test database, with helpers to create members and
 * tokens. For tests of channels that cannot import `@annex-hq/database`.
 */
export async function createTestAuth() {
  const { db, reset, close } = await createTestDb();
  const auth = createAuth({ db, limit: createRateLimiter(db), setupSecret: undefined });

  async function newMember(displayName: string, profile: "member" | "admin" = "member") {
    const [user] = await db
      .insert(users)
      .values({ displayName, profile })
      .returning({ id: users.id });
    if (!user) throw new Error("no user");
    const principal: MemberPrincipal = {
      kind: "member",
      member: { userId: user.id, displayName, profile },
      credential: { kind: "session" },
    };
    return principal;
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
