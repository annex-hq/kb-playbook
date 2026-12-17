import { authEvents, authSessions, authTokens, users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";
import {
  AuthenticationError,
  ForbiddenError,
  InvalidCredentialsError,
  RateLimitedError,
  TakenError,
  ValidationError,
} from "./errors.ts";
import { anonymous, type MemberPrincipal } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { ATTEMPT_LIMIT, createAuth } from "./service.ts";
import { sessionPrincipal } from "./testing.ts";

/** Runs once, between a password verification and what the service does with its answer. */
const afterVerification = vi.hoisted(() => ({
  run: undefined as (() => Promise<void>) | undefined,
}));
vi.mock("./crypto.ts", async (importOriginal) => {
  const crypto = await importOriginal<typeof import("./crypto.ts")>();
  return {
    ...crypto,
    verifyPassword: async (hash: string, password: string) => {
      const matches = await crypto.verifyPassword(hash, password);
      const run = afterVerification.run;
      afterVerification.run = undefined;
      await run?.();
      return matches;
    },
  };
});

const { db, reset, close } = await createTestDb();
afterAll(close);

const start = new Date("2026-01-01T00:00:00Z").getTime();
let now = new Date(start);
const clock = () => now;
const auth = createAuth({
  db,
  limit: createRateLimiter(db, clock),
  setupSecret: "a setup secret of 24 chars+",
  clock,
});

const password = "correct horse battery";
const newPassword = "another long password";

/** Ada, the first admin, signed in with a session. */
let ada: MemberPrincipal;
let session: string;

async function signIn(login = "ada", secret = password) {
  return (await auth.signInWithPassword(anonymous, { login, password: secret })).token;
}
const principalOf = (cookie: string) => auth.resolvePrincipal({ cookie });

beforeEach(async () => {
  await reset();
  now = new Date(start);
  await auth.createFirstAdmin(anonymous, {
    setupSecret: "a setup secret of 24 chars+",
    login: "ada",
    displayName: "Ada",
    password,
  });
  session = await signIn();
  ada = (await principalOf(session)) as MemberPrincipal;
});

async function otherMember(displayName: string) {
  const [user] = await db
    .insert(users)
    .values({ displayName, profile: "member" })
    .returning({ id: users.id });
  if (!user) throw new Error("no user");
  return sessionPrincipal(db, { userId: user.id, displayName, profile: "member" });
}

async function viaToken(scope: "full_access" | "read_only") {
  const { token } = await auth.createToken(ada, { name: scope, scope });
  return auth.requirePrincipal({ surface: "api", authorization: `Bearer ${token}` });
}

/** The name of Ada and the row version Postgres gives it: a write changes the version. */
async function adaRow() {
  const [row] = await db
    .select({ name: users.displayName, version: sql<string>`xmin::text` })
    .from(users)
    .where(eq(users.id, ada.member.userId));
  return row;
}
const kinds = async () => (await db.select().from(authEvents)).map((event) => event.kind);

describe("getOwnLogin", () => {
  test("gives the caller's login, to a session only", async () => {
    expect(await auth.getOwnLogin(ada)).toBe("ada");
    await expect(auth.getOwnLogin(anonymous)).rejects.toBeInstanceOf(AuthenticationError);
    await expect(auth.getOwnLogin(await viaToken("full_access"))).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("changeDisplayName", () => {
  test("changes the name, trimmed, and journals nothing", async () => {
    const before = await kinds();
    await auth.changeDisplayName(ada, { displayName: "  Ada Lovelace " });
    expect((await adaRow())?.name).toBe("Ada Lovelace");
    expect(await kinds()).toEqual(before);
  });

  test("allows a change of case of one's own name", async () => {
    await auth.changeDisplayName(ada, { displayName: "ADA" });
    expect((await adaRow())?.name).toBe("ADA");
  });

  test("refuses a name another member has, ignoring case", async () => {
    await otherMember("Grace");
    const error = await auth
      .changeDisplayName(ada, { displayName: " grace " })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(TakenError);
    expect((await adaRow())?.name).toBe("Ada");
  });

  test("writes nothing for an identical name", async () => {
    const before = await adaRow();
    await auth.changeDisplayName(ada, { displayName: " Ada " });
    expect(await adaRow()).toEqual(before);
  });

  test("refuses an empty or long name", async () => {
    for (const displayName of ["   ", "a".repeat(61)]) {
      await expect(auth.changeDisplayName(ada, { displayName })).rejects.toBeInstanceOf(
        ValidationError,
      );
    }
    await auth.changeDisplayName(ada, { displayName: "a".repeat(60) });
  });

  test("refuses a token of any scope and anonymous", async () => {
    for (const scope of ["full_access", "read_only"] as const) {
      await expect(
        auth.changeDisplayName(await viaToken(scope), { displayName: "Eve" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(auth.changeDisplayName(anonymous, { displayName: "Eve" })).rejects.toBeInstanceOf(
      AuthenticationError,
    );
    expect((await adaRow())?.name).toBe("Ada");
  });
});

describe("changePassword", () => {
  const change = (input: { currentPassword?: string; newPassword?: string } = {}) =>
    auth.changePassword(ada, {
      currentPassword: password,
      newPassword,
      sessionToken: session,
      ...input,
    });

  test("revokes the other sessions and all tokens, keeps the current session and journals", async () => {
    const other = await signIn();
    const { token } = await auth.createToken(ada, { name: "ci", scope: "full_access" });
    const bob = await otherMember("Bob");
    const bobSession = await auth.createSession(bob, { userId: bob.member.userId });
    await auth.createToken(bob, { name: "bob", scope: "full_access" });

    await change();

    expect((await principalOf(session)).kind).toBe("member");
    expect(await principalOf(other)).toEqual(anonymous);
    expect(await auth.resolvePrincipal({ authorization: `Bearer ${token}` })).toEqual(anonymous);
    expect(await auth.listTokens(ada)).toEqual([]);
    expect((await principalOf(bobSession.token)).kind).toBe("member");
    expect(await auth.listTokens(bob)).toHaveLength(1);
    expect((await kinds()).filter((kind) => kind === "password_changed")).toHaveLength(1);
    await expect(signIn()).rejects.toBeInstanceOf(InvalidCredentialsError);
    await signIn("ada", newPassword);
  });

  test("lets only one of two simultaneous changes through", async () => {
    const results = await Promise.allSettled([
      change(),
      change({ newPassword: "a third long password" }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await kinds()).filter((kind) => kind === "password_changed")).toHaveLength(1);
  });

  test("refuses a sign-in that verified the password it replaces", async () => {
    afterVerification.run = () => change();
    await expect(signIn()).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(await db.select().from(authSessions)).toHaveLength(1);
    expect(await kinds()).toContain("sign_in_failed");
  });

  test("creates no token for a request whose session it has revoked", async () => {
    const stale = await principalOf(await signIn());
    await change();
    await expect(
      auth.createToken(stale, { name: "late", scope: "full_access" }),
    ).rejects.toBeInstanceOf(AuthenticationError);
    expect(await db.select().from(authTokens)).toEqual([]);
  });

  test("accepts the current password as the new one, with the same revocations", async () => {
    const other = await signIn();
    await change({ newPassword: password });
    expect(await principalOf(other)).toEqual(anonymous);
    expect(await kinds()).toContain("password_changed");
    await signIn();
  });

  test("changes nothing when one of its writes fails", async () => {
    const other = await signIn();
    await auth.createToken(ada, { name: "ci", scope: "full_access" });
    await db.execute(sql`alter table auth_events add constraint no_change
      check (kind <> 'password_changed')`);
    try {
      await expect(change()).rejects.toThrow();
    } finally {
      await db.execute(sql`alter table auth_events drop constraint no_change`);
    }
    expect((await principalOf(other)).kind).toBe("member");
    expect(await db.select().from(authSessions)).toHaveLength(2);
    expect((await db.select().from(authTokens))[0]?.revokedAt).toBeNull();
    await signIn();
  });

  test("refuses a wrong current password and a short new one, changing nothing", async () => {
    const other = await signIn();
    const wrong = await change({ currentPassword: "wrong password!" }).catch((e: unknown) => e);
    expect(wrong).toMatchObject({ name: "ValidationError", fields: ["currentPassword"] });
    await expect(change({ newPassword: "short" })).rejects.toBeInstanceOf(ValidationError);
    expect((await principalOf(other)).kind).toBe("member");
    expect(await kinds()).not.toContain("password_changed");
    await signIn();
  });

  test("counts every attempt and refuses the sixth in 15 minutes, per member", async () => {
    for (let i = 0; i < ATTEMPT_LIMIT.max; i++) {
      await expect(change({ currentPassword: "wrong password!" })).rejects.toBeInstanceOf(
        ValidationError,
      );
    }
    await expect(change()).rejects.toBeInstanceOf(RateLimitedError);
    const bob = await otherMember("Bob");
    await expect(
      auth.changePassword(bob, { currentPassword: "x", newPassword, sessionToken: "none" }),
    ).rejects.toBeInstanceOf(ValidationError);
    now = new Date(start + ATTEMPT_LIMIT.windowSeconds * 1000);
    await change();
  });

  test("refuses a token of any scope and anonymous", async () => {
    for (const scope of ["full_access", "read_only"] as const) {
      const principal = await viaToken(scope);
      await expect(
        auth.changePassword(principal, {
          currentPassword: password,
          newPassword,
          sessionToken: session,
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(
      auth.changePassword(anonymous, {
        currentPassword: password,
        newPassword,
        sessionToken: session,
      }),
    ).rejects.toBeInstanceOf(AuthenticationError);
    await signIn();
  });
});
