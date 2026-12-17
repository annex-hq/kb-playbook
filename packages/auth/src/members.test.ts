import { authCredentials, authEvents, authSessions, authTokens, users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import {
  AuthenticationError,
  ForbiddenError,
  InvalidCredentialsError,
  NotFoundError,
} from "./errors.ts";
import { anonymous, type MemberPrincipal, type Principal, type Profile } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createAuth } from "./service.ts";

const { db, reset, close } = await createTestDb();
afterAll(close);
beforeEach(reset);

const auth = createAuth({ db, limit: createRateLimiter(db), setupSecret: undefined });

async function newMember(displayName: string, profile: Profile = "member", active = true) {
  const [user] = await db
    .insert(users)
    .values({ displayName, profile, active })
    .returning({ id: users.id });
  if (!user) throw new Error("no user");
  const principal: MemberPrincipal = {
    kind: "member",
    member: { userId: user.id, displayName, profile },
    credential: { kind: "session" },
  };
  return principal;
}
const newAdmin = (displayName = "Ada") => newMember(displayName, "admin");
const idOf = (principal: MemberPrincipal) => ({ userId: principal.member.userId });

const events = async () => (await db.select().from(authEvents)).map((e) => [e.kind, e.userId]);
const isActive = async (principal: MemberPrincipal) => {
  const [row] = await db
    .select({ active: users.active })
    .from(users)
    .where(eq(users.id, principal.member.userId));
  return row?.active;
};

describe("listMembers", () => {
  test("gives the fields without login, active first, each group by name ignoring case", async () => {
    const zoe = await newAdmin("zoe");
    await newMember("Bob");
    await newMember("alice");
    await newMember("Émile");
    await newMember("dan", "member", false);
    await newMember("Carl", "member", false);
    await db
      .insert(authCredentials)
      .values({ ...idOf(zoe), login: "zoe-login", passwordHash: "x" });

    const members = await auth.listMembers(zoe);

    expect(members.map((m) => [m.displayName, m.active])).toEqual([
      ["alice", true],
      ["Bob", true],
      ["Émile", true],
      ["zoe", true],
      ["Carl", false],
      ["dan", false],
    ]);
    expect(members[3]).toEqual({
      ...idOf(zoe),
      displayName: "zoe",
      profile: "admin",
      createdAt: expect.any(Date),
      active: true,
    });
    expect(JSON.stringify(members)).not.toContain("zoe-login");
  });
});

describe("deactivation and reactivation", () => {
  const password = "correct horse battery";

  test("closes sign-in, session and token without deleting anything, then opens them again", async () => {
    // The first account is the one the services create with a password; it is made a member.
    const service = createAuth({ db, limit: createRateLimiter(db), setupSecret: "secret" });
    const { userId } = await service.createFirstAdmin(anonymous, {
      setupSecret: "secret",
      login: "bob",
      displayName: "Bob",
      password,
    });
    await db.update(users).set({ profile: "member" }).where(eq(users.id, userId));
    const admin = await newAdmin();
    const signIn = () => service.signInWithPassword(anonymous, { login: "bob", password });
    const session = await signIn();
    const bob = await service.resolvePrincipal({ cookie: session.token });
    const { token } = await service.createToken(bob, { name: "cli", scope: "full_access" });
    const bySession = () => service.resolvePrincipal({ cookie: session.token });
    const byToken = () => service.resolvePrincipal({ authorization: `Bearer ${token}` });
    const rows = async () => [
      await db.select().from(authCredentials),
      await db.select().from(authSessions),
      // `last_used_at` moves with every use.
      (await db.select().from(authTokens)).map(({ lastUsedAt: _, ...row }) => row),
    ];
    const before = await rows();

    await service.deactivateMember(admin, { userId });

    const refused = await signIn().catch((error: unknown) => error);
    const wrongPassword = await service
      .signInWithPassword(anonymous, { login: "bob", password: "wrong password!" })
      .catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(InvalidCredentialsError);
    expect(refused).toEqual(wrongPassword);
    expect(await bySession()).toEqual(anonymous);
    expect(await byToken()).toEqual(anonymous);
    expect(await rows()).toEqual(before);

    await service.reactivateMember(admin, { userId });

    expect(await bySession()).toMatchObject({ member: { userId } });
    expect(await byToken()).toMatchObject({ member: { userId } });
    await expect(signIn()).resolves.toHaveProperty("token");
  });

  test("journals each real change once and nothing for a repeated action", async () => {
    const ada = await newAdmin();
    const bob = await newMember("Bob");

    await auth.reactivateMember(ada, idOf(bob));
    expect(await events()).toEqual([]);
    await auth.deactivateMember(ada, idOf(bob));
    await auth.deactivateMember(ada, idOf(bob));
    await auth.reactivateMember(ada, idOf(bob));
    await auth.reactivateMember(ada, idOf(bob));

    expect(await events()).toEqual([
      ["member_deactivated", bob.member.userId],
      ["member_reactivated", bob.member.userId],
    ]);
  });

  test("refuses the actor's own account, however its id is written", async () => {
    const ada = await newAdmin();
    for (const userId of [ada.member.userId, ada.member.userId.toUpperCase()]) {
      await expect(auth.deactivateMember(ada, { userId })).rejects.toBeInstanceOf(ForbiddenError);
      await expect(auth.reactivateMember(ada, { userId })).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await isActive(ada)).toBe(true);
    expect(await events()).toEqual([]);
  });

  test("answers NotFoundError for an unknown user", async () => {
    const ada = await newAdmin();
    for (const userId of ["00000000-0000-0000-0000-000000000000", "nobody"]) {
      await expect(auth.deactivateMember(ada, { userId })).rejects.toBeInstanceOf(NotFoundError);
      await expect(auth.reactivateMember(ada, { userId })).rejects.toBeInstanceOf(NotFoundError);
    }
  });

  test("of two admins deactivating each other at once, one succeeds and one stays active", async () => {
    const ada = await newAdmin();
    const grace = await newAdmin("Grace");

    const results = await Promise.allSettled([
      auth.deactivateMember(ada, idOf(grace)),
      auth.deactivateMember(grace, idOf(ada)),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(ForbiddenError);
    expect([await isActive(ada), await isActive(grace)].sort()).toEqual([false, true]);
    expect(await events()).toHaveLength(1);
  });

  test("refuses an actor who is no longer an active admin", async () => {
    const ada = await newAdmin();
    const bob = await newMember("Bob");
    for (const change of [{ active: false }, { active: true, profile: "member" as const }]) {
      await db.update(users).set(change).where(eq(users.id, ada.member.userId));
      await expect(auth.deactivateMember(ada, idOf(bob))).rejects.toBeInstanceOf(ForbiddenError);
      await expect(auth.reactivateMember(ada, idOf(bob))).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await isActive(bob)).toBe(true);
  });
});

describe("rights", () => {
  const services = {
    listMembers: (principal: Principal, _userId: string) => auth.listMembers(principal),
    deactivateMember: (principal: Principal, userId: string) =>
      auth.deactivateMember(principal, { userId }),
    reactivateMember: (principal: Principal, userId: string) =>
      auth.reactivateMember(principal, { userId }),
  };

  test.each(Object.entries(services))("%s is for an admin only", async (_name, service) => {
    const ada = await newAdmin();
    const bob = await newMember("Bob");
    const readOnly: Principal = { ...ada, credential: { kind: "token", scope: "read_only" } };
    // A deactivated member as a request sees them: the principal their token resolves to.
    const gone = await newAdmin("Gone");
    const { token } = await auth.createToken(gone, { name: "cli", scope: "full_access" });
    await auth.deactivateMember(ada, idOf(gone));
    const deactivated = await auth.resolvePrincipal({ authorization: `Bearer ${token}` });

    for (const [principal, error] of [
      [anonymous, AuthenticationError],
      [bob, ForbiddenError],
      [readOnly, ForbiddenError],
      [deactivated, AuthenticationError],
    ] as const) {
      await expect(service(principal, bob.member.userId)).rejects.toBeInstanceOf(error);
    }
    await service(ada, bob.member.userId);
  });
});
