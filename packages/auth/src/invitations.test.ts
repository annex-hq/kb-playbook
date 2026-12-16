import {
  authCredentials,
  authEvents,
  authInvitations,
  authSessions,
  users,
} from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { sha256Hex } from "./crypto.ts";
import {
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  TakenError,
  ValidationError,
} from "./errors.ts";
import { anonymous, type MemberPrincipal, type Principal, type Profile } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createAuth } from "./service.ts";

const { db, reset, close } = await createTestDb();
afterAll(close);

const start = new Date("2026-01-01T00:00:00Z").getTime();
const day = 24 * 3600 * 1000;
let now = new Date(start);
beforeEach(async () => {
  await reset();
  now = new Date(start);
});
const clock = () => now;
const auth = createAuth({
  db,
  limit: createRateLimiter(db, clock),
  setupSecret: undefined,
  clock,
});

async function newMember(displayName: string, profile: Profile = "member") {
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
const newAdmin = (displayName = "Ada") => newMember(displayName, "admin");

const events = async () => (await db.select().from(authEvents)).map((e) => [e.kind, e.userId]);

describe("createInvitation", () => {
  test("returns a 32-byte token once, stores only its hash, expires after 3 days and journals", async () => {
    const ada = await newAdmin();
    const created = await auth.createInvitation(ada, { profile: "admin" });

    expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(created.token, "base64url")).toHaveLength(32);
    expect(created).toMatchObject({ profile: "admin", expiresAt: new Date(start + 3 * day) });
    const rows = await db.select().from(authInvitations);
    expect(rows).toEqual([
      {
        id: created.id,
        tokenHash: sha256Hex(created.token),
        profile: "admin",
        createdBy: ada.member.userId,
        createdAt: now,
        expiresAt: created.expiresAt,
        revokedAt: null,
        usedAt: null,
        usedBy: null,
      },
    ]);
    expect(await events()).toEqual([["invitation_created", ada.member.userId]]);
    expect(JSON.stringify([rows, await db.select().from(authEvents)])).not.toContain(created.token);
  });

  test("invites a member by default and refuses an unknown profile", async () => {
    const ada = await newAdmin();
    expect((await auth.createInvitation(ada, {})).profile).toBe("member");
    await expect(
      auth.createInvitation(ada, { profile: "owner" as Profile }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.select().from(authInvitations)).toHaveLength(1);
  });

  test("the database refuses an unknown profile and a hash that is not SHA-256", async () => {
    const ada = await newAdmin();
    const row = {
      tokenHash: sha256Hex("x"),
      profile: "member" as const,
      createdBy: ada.member.userId,
      expiresAt: now,
    };
    await expect(
      db.insert(authInvitations).values({ ...row, profile: "owner" as "member" }),
    ).rejects.toThrow();
    await expect(
      db.insert(authInvitations).values({ ...row, tokenHash: "clear token" }),
    ).rejects.toThrow();
  });
});

describe("listInvitations", () => {
  test("shows the pending invitations of every admin, without hash", async () => {
    const ada = await newAdmin();
    const bob = await newAdmin("Bob");
    const expired = await auth.createInvitation(ada, {});
    now = new Date(start + day);
    const fromAda = await auth.createInvitation(ada, {});
    now = new Date(start + day + 1000);
    const fromBob = await auth.createInvitation(bob, { profile: "admin" });
    const revoked = await auth.createInvitation(ada, {});
    await auth.revokeInvitation(ada, { id: revoked.id });
    const used = await auth.createInvitation(ada, {});
    await db.update(authInvitations).set({ usedAt: now }).where(eq(authInvitations.id, used.id));
    // Exactly at its expiry, an invitation is no longer pending.
    now = expired.expiresAt;
    // An invitation outlives the deactivation of its issuer.
    await db.update(users).set({ active: false }).where(eq(users.id, bob.member.userId));

    expect(await auth.listInvitations(ada)).toStrictEqual([
      {
        id: fromBob.id,
        profile: "admin",
        invitedBy: "Bob",
        createdAt: new Date(start + day + 1000),
        expiresAt: fromBob.expiresAt,
      },
      {
        id: fromAda.id,
        profile: "member",
        invitedBy: "Ada",
        createdAt: new Date(start + day),
        expiresAt: fromAda.expiresAt,
      },
    ]);
  });
});

describe("revokeInvitation", () => {
  test("removes the invitation from the list and journals once", async () => {
    const ada = await newAdmin();
    const bob = await newAdmin("Bob");
    const { id } = await auth.createInvitation(ada, {});

    await auth.revokeInvitation(bob, { id });
    now = new Date(start + 5000);
    await auth.revokeInvitation(bob, { id });

    expect(await auth.listInvitations(ada)).toEqual([]);
    const [row] = await db.select().from(authInvitations);
    expect(row?.revokedAt).toEqual(new Date(start));
    expect(await events()).toEqual([
      ["invitation_created", ada.member.userId],
      ["invitation_revoked", bob.member.userId],
    ]);
  });

  test("leaves a used or expired invitation as it is, without journal", async () => {
    const ada = await newAdmin();
    const used = await auth.createInvitation(ada, {});
    await db.update(authInvitations).set({ usedAt: now }).where(eq(authInvitations.id, used.id));
    const expired = await auth.createInvitation(ada, {});
    now = expired.expiresAt;

    await auth.revokeInvitation(ada, { id: used.id });
    await auth.revokeInvitation(ada, { id: expired.id });

    const rows = await db.select().from(authInvitations);
    expect(rows.map((row) => row.revokedAt)).toEqual([null, null]);
    expect((await events()).map(([kind]) => kind)).not.toContain("invitation_revoked");
  });

  test.each(["00000000-0000-4000-8000-000000000000", "not-an-id"])(
    "answers not found for the unknown id %s",
    async (id) => {
      const ada = await newAdmin();
      await expect(auth.revokeInvitation(ada, { id })).rejects.toBeInstanceOf(NotFoundError);
      expect(await events()).toEqual([]);
    },
  );
});

describe("rights", () => {
  const services: [string, (principal: Principal, id: string) => Promise<unknown>][] = [
    ["createInvitation", (principal) => auth.createInvitation(principal, {})],
    ["listInvitations", (principal) => auth.listInvitations(principal)],
    ["revokeInvitation", (principal, id) => auth.revokeInvitation(principal, { id })],
  ];

  async function deactivatedAdmin() {
    const eve = await newAdmin("Eve");
    const { token } = await auth.createSession(eve, { userId: eve.member.userId });
    await db.update(users).set({ active: false }).where(eq(users.id, eve.member.userId));
    return auth.resolvePrincipal({ cookie: token });
  }

  async function deactivatedMember() {
    const eve = await newMember("Eve");
    const { token } = await auth.createSession(eve, { userId: eve.member.userId });
    await db.update(users).set({ active: false }).where(eq(users.id, eve.member.userId));
    return auth.resolvePrincipal({ cookie: token });
  }

  async function readOnlyToken() {
    const eve = await newAdmin("Eve");
    const { token } = await auth.createToken(eve, { name: "ci", scope: "read_only" });
    return auth.resolvePrincipal({ authorization: `Bearer ${token}` });
  }

  const refused: [string, () => Promise<Principal>, new () => Error][] = [
    ["an anonymous caller", async () => anonymous, AuthenticationError],
    ["a member", () => newMember("Eve"), ForbiddenError],
    ["a read_only token of an admin", readOnlyToken, ForbiddenError],
    ["a deactivated member", deactivatedMember, AuthenticationError],
    ["a deactivated admin", deactivatedAdmin, AuthenticationError],
  ];

  describe.each(services)("%s", (_name, call) => {
    test.each(refused)("refuses %s and changes nothing", async (_who, principalOf, error) => {
      const ada = await newAdmin();
      const { id } = await auth.createInvitation(ada, {});
      const principal = await principalOf();
      const before = [await db.select().from(authInvitations), await events()];

      await expect(call(principal, id)).rejects.toBeInstanceOf(error);
      expect([await db.select().from(authInvitations), await events()]).toEqual(before);
    });

    test("accepts an admin", async () => {
      const ada = await newAdmin();
      const { id } = await auth.createInvitation(ada, {});
      await call(ada, id);
    });
  });
});

describe("acceptInvitation", () => {
  const invitee = {
    login: "grace",
    displayName: "  Grace  ",
    password: "correct horse battery",
    clientKey: "203.0.113.1",
  };
  const accept = (token: string, overrides: Partial<typeof invitee> = {}) =>
    auth.acceptInvitation(anonymous, { ...invitee, ...overrides, token });
  const isValid = (token: string) => auth.invitationIsValid(anonymous, { token });
  const written = async () => [
    await db.select().from(users),
    await db.select().from(authCredentials),
    await db.select().from(authSessions),
    await db.select().from(authInvitations),
    await events(),
  ];
  const failure = (promise: Promise<unknown>) =>
    promise.then(
      () => undefined,
      (error: unknown) => error,
    );

  test("creates the account with the invitation's profile, a session and a journal line", async () => {
    const ada = await newAdmin();
    const { id, token } = await auth.createInvitation(ada, { profile: "admin" });
    now = new Date(start + day);

    const session = await accept(token);

    const principal = await auth.resolvePrincipal({ cookie: session.token });
    expect(principal).toMatchObject({
      kind: "member",
      member: { displayName: "Grace", profile: "admin" },
    });
    const userId = principal.kind === "member" ? principal.member.userId : "";
    const [row] = await db.select().from(authInvitations).where(eq(authInvitations.id, id));
    expect(row).toMatchObject({ usedAt: now, usedBy: userId });
    expect((await events()).at(-1)).toEqual(["invitation_accepted", userId]);
    await expect(
      auth.signInWithPassword(anonymous, { login: "grace", password: invitee.password }),
    ).resolves.toMatchObject({ token: expect.any(String) });
  });

  test.each(["unknown", "malformed", "used", "expired", "revoked"])(
    "gives the one error for an %s link and writes nothing",
    async (kind) => {
      const ada = await newAdmin();
      const created = await auth.createInvitation(ada, {});
      let { token } = created;
      if (kind === "unknown") token = "A".repeat(43);
      if (kind === "malformed") token = "not a token!";
      if (kind === "used") await accept(token, { login: "first", displayName: "First" });
      if (kind === "revoked") await auth.revokeInvitation(ada, { id: created.id });
      if (kind === "expired") now = created.expiresAt;
      const before = await written();

      expect(await isValid(token)).toBe(false);
      const error = await failure(accept(token));
      expect(error).toBeInstanceOf(ValidationError);
      expect(error).toMatchObject({
        message: "This invitation is no longer valid",
        fields: ["token"],
      });
      expect(await written()).toEqual(before);
    },
  );

  test("checking the validity of a link counts no attempt", async () => {
    const { token } = await auth.createInvitation(await newAdmin(), {});
    for (let i = 0; i < 10; i++) expect(await isValid(token)).toBe(true);
    await expect(accept(token)).resolves.toBeDefined();
  });

  test("creates one account for two simultaneous submissions", async () => {
    const { token } = await auth.createInvitation(await newAdmin(), {});

    const results = await Promise.allSettled([
      accept(token),
      accept(token, { login: "linus", displayName: "Linus" }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { fields: ["token"] },
    });
    expect(await db.select().from(users)).toHaveLength(2);
    expect(await db.select().from(authSessions)).toHaveLength(1);
  });

  test.each([
    ["login", { login: "taken", displayName: "Grace" }],
    ["displayName", { login: "grace", displayName: "aDA" }],
  ])("refuses a taken %s, writes nothing and keeps the link", async (field, input) => {
    const ada = await newAdmin();
    await db
      .insert(authCredentials)
      .values({ userId: ada.member.userId, login: "taken", passwordHash: "x" });
    const { token } = await auth.createInvitation(ada, {});
    const before = await written();

    const error = await failure(accept(token, input));

    expect(error).toBeInstanceOf(TakenError);
    expect(error).toMatchObject({ fields: [field] });
    expect(await written()).toEqual(before);
    await expect(accept(token)).resolves.toBeDefined();
  });

  test.each([
    ["login", { login: "Grace Hopper" }],
    ["displayName", { displayName: "g".repeat(61) }],
    ["password", { password: "short" }],
  ])("refuses an invalid %s, writes nothing and keeps the link", async (field, input) => {
    const { token } = await auth.createInvitation(await newAdmin(), {});
    const before = await written();

    await expect(accept(token, input)).rejects.toMatchObject({ fields: [field] });

    expect(await written()).toEqual(before);
    expect(await isValid(token)).toBe(true);
  });

  test("accepts a link whose issuer is deactivated", async () => {
    const ada = await newAdmin();
    const { token } = await auth.createInvitation(ada, {});
    await db.update(users).set({ active: false }).where(eq(users.id, ada.member.userId));
    expect(await isValid(token)).toBe(true);
    await expect(accept(token)).resolves.toBeDefined();
  });

  test("refuses the sixth attempt of a client in 15 minutes before checking the link", async () => {
    const { token } = await auth.createInvitation(await newAdmin(), {});
    for (let i = 0; i < 5; i++) {
      await expect(accept("unknown")).rejects.toBeInstanceOf(ValidationError);
    }
    // An unknown link is not told apart: the limiter answers first.
    await expect(accept("unknown")).rejects.toBeInstanceOf(RateLimitedError);
    await expect(accept(token)).rejects.toBeInstanceOf(RateLimitedError);
    expect(await isValid(token)).toBe(true);
    // Another client has its own count.
    await expect(accept(token, { clientKey: "203.0.113.2" })).resolves.toBeDefined();
  });
});
