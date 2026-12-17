import { authCredentials, authEvents, authSessions, users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { sha256Hex } from "./crypto.ts";
import {
  ForbiddenError,
  InvalidCredentialsError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "./errors.ts";
import { anonymous, type MemberPrincipal } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import {
  ATTEMPT_LIMIT,
  createAuth,
  PASSWORD_MIN_LENGTH,
  SESSION_LIFETIME_SECONDS,
  sessionCookie,
} from "./service.ts";

const { db, reset, close } = await createTestDb();
afterAll(close);
beforeEach(reset);

const start = new Date("2026-01-01T00:00:00Z").getTime();
let now = new Date(start);
const at = (seconds: number) => {
  now = new Date(start + seconds * 1000);
};
beforeEach(() => at(0));

const SECRET = "s3cret-".repeat(4);
const clock = () => now;
const auth = createAuth({ db, limit: createRateLimiter(db, clock), setupSecret: SECRET, clock });

const admin = {
  setupSecret: SECRET,
  login: "ada",
  displayName: "Ada",
  password: "correct horse battery",
};

const count = async (table: typeof users | typeof authSessions | typeof authEvents) =>
  (await db.select().from(table)).length;

describe("createFirstAdmin", () => {
  test("with the right secret on an empty database creates an admin who can sign in and be resolved", async () => {
    const { userId } = await auth.createFirstAdmin(anonymous, admin);
    const [user] = await db.select().from(users);
    expect(user).toMatchObject({ id: userId, displayName: "Ada", profile: "admin", active: true });

    const session = await auth.signInWithPassword(anonymous, {
      login: "ada",
      password: admin.password,
    });
    expect(await auth.resolvePrincipal({ cookie: session.token })).toEqual({
      kind: "member",
      member: { userId, displayName: "Ada", profile: "admin" },
      credential: { kind: "session", sessionHash: sha256Hex(session.token) },
    });
  });

  test("stores an argon2id hash, never the password, and writes an event without secret", async () => {
    await auth.createFirstAdmin(anonymous, admin);
    const [credential] = await db.select().from(authCredentials);
    expect(credential?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(credential?.passwordHash).not.toContain(admin.password);
    const events = await db.select().from(authEvents);
    expect(events.map((event) => event.kind)).toEqual(["first_admin_created"]);
    expect(JSON.stringify(events)).not.toContain(SECRET);
  });

  test("a wrong secret creates nothing, is journaled and counts as an attempt", async () => {
    await expect(
      auth.createFirstAdmin(anonymous, { ...admin, setupSecret: "wrong" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(await count(users)).toBe(0);
    expect((await db.select().from(authEvents)).map((event) => event.kind)).toEqual([
      "setup_secret_rejected",
    ]);
    const [counter] = await db
      .execute<{ count: number }>(sql`select count from rate_limits where key = 'setup-secret'`)
      .then((result) => result.rows);
    expect(counter?.count).toBe(1);
  });

  test("a secret that is a prefix or an extension of the real one is refused", async () => {
    for (const setupSecret of [SECRET.slice(0, -1), `${SECRET}x`, ""]) {
      await expect(
        auth.createFirstAdmin(anonymous, { ...admin, setupSecret }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    expect(await count(users)).toBe(0);
  });

  test("a deployment without setup secret refuses every call", async () => {
    const unconfigured = createAuth({
      db,
      limit: createRateLimiter(db, clock),
      setupSecret: undefined,
    });
    await expect(unconfigured.createFirstAdmin(anonymous, admin)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(await count(users)).toBe(0);
  });

  test("once any account exists it is refused as not found, even with the right secret", async () => {
    await auth.createFirstAdmin(anonymous, admin);
    await expect(
      auth.createFirstAdmin(anonymous, { ...admin, login: "bob", displayName: "Bob" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(await count(users)).toBe(1);
  });

  test("two concurrent calls create one account", async () => {
    const results = await Promise.allSettled([
      auth.createFirstAdmin(anonymous, admin),
      auth.createFirstAdmin(anonymous, { ...admin, login: "bob", displayName: "Bob" }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(await count(users)).toBe(1);
  });

  test("an existing account answers not found even when the limiter is exhausted", async () => {
    await auth.createFirstAdmin(anonymous, admin);
    for (let i = 0; i < ATTEMPT_LIMIT.max + 1; i++) {
      await expect(auth.createFirstAdmin(anonymous, admin)).rejects.toBeInstanceOf(NotFoundError);
    }
  });

  test("the limiter refuses the call after the allowed attempts, then allows again after the window", async () => {
    for (let i = 0; i < ATTEMPT_LIMIT.max; i++) {
      await expect(
        auth.createFirstAdmin(anonymous, { ...admin, setupSecret: "wrong" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    }
    await expect(auth.createFirstAdmin(anonymous, admin)).rejects.toBeInstanceOf(RateLimitedError);
    expect(await count(users)).toBe(0);
    at(ATTEMPT_LIMIT.windowSeconds);
    await expect(auth.createFirstAdmin(anonymous, admin)).resolves.toBeDefined();
  });

  test("a validation error names the field it is about", async () => {
    const field = async (input: Partial<typeof admin>) =>
      auth.createFirstAdmin(anonymous, { ...admin, ...input }).catch((error) => error.fields[0]);
    expect(await field({ login: "A" })).toBe("login");
    expect(await field({ displayName: "" })).toBe("displayName");
    expect(await field({ password: "short" })).toBe("password");
  });

  describe("input rules", () => {
    test.each([
      ["2 characters", "ab", false],
      ["3 characters", "abc", true],
      ["40 characters", "a".repeat(40), true],
      ["41 characters", "a".repeat(41), false],
      ["uppercase", "Ada", false],
      ["a space", "a da", false],
      ["allowed punctuation", "a.d_a-1", true],
    ])("login of %s", async (_name, login, valid) => {
      const call = auth.createFirstAdmin(anonymous, { ...admin, login });
      if (valid) await expect(call).resolves.toBeDefined();
      else await expect(call).rejects.toBeInstanceOf(ValidationError);
    });

    test("password of 11 characters is refused, 12 is accepted, with no composition rule", async () => {
      expect(PASSWORD_MIN_LENGTH).toBe(12);
      await expect(
        auth.createFirstAdmin(anonymous, { ...admin, password: "a".repeat(11) }),
      ).rejects.toBeInstanceOf(ValidationError);
      expect(await count(users)).toBe(0);
      await expect(
        auth.createFirstAdmin(anonymous, { ...admin, password: "a".repeat(12) }),
      ).resolves.toBeDefined();
    });

    test("display name is trimmed and limited to 1 to 60 characters", async () => {
      for (const displayName of ["", "   ", "a".repeat(61)]) {
        await expect(
          auth.createFirstAdmin(anonymous, { ...admin, displayName }),
        ).rejects.toBeInstanceOf(ValidationError);
      }
      await expect(
        auth.createFirstAdmin(anonymous, { ...admin, displayName: "😀".repeat(61) }),
      ).rejects.toBeInstanceOf(ValidationError);
      await auth.createFirstAdmin(anonymous, { ...admin, displayName: `  ${"a".repeat(60)}  ` });
      expect((await db.select().from(users))[0]?.displayName).toBe("a".repeat(60));
    });
  });
});

describe("setupIsOpen", () => {
  test("is true on an empty database and false once an account exists", async () => {
    expect(await auth.setupIsOpen(anonymous)).toBe(true);
    await auth.createFirstAdmin(anonymous, admin);
    expect(await auth.setupIsOpen(anonymous)).toBe(false);
  });

  test("does not count an attempt", async () => {
    for (let i = 0; i <= ATTEMPT_LIMIT.max; i++) await auth.setupIsOpen(anonymous);
    await expect(auth.createFirstAdmin(anonymous, admin)).resolves.toBeDefined();
  });
});

describe("SQL constraints", () => {
  const insertUser = (displayName: string, profile = "member") =>
    db.execute(sql`insert into users (display_name, profile) values (${displayName}, ${profile})`);

  test("display name uniqueness ignores case", async () => {
    await insertUser("Ada");
    await expect(insertUser("ADA")).rejects.toThrow();
    await expect(insertUser("ada")).rejects.toThrow();
  });

  test("profile must be member or admin; display name must be trimmed and 1 to 60 characters", async () => {
    await expect(insertUser("Bob", "owner")).rejects.toThrow();
    await expect(insertUser("")).rejects.toThrow();
    await expect(insertUser(" Bob")).rejects.toThrow();
    await expect(insertUser("b".repeat(61))).rejects.toThrow();
    await expect(insertUser("b".repeat(60))).resolves.toBeDefined();
  });

  test("login format and uniqueness are enforced by the database", async () => {
    await insertUser("Bob");
    const [bob] = await db.select().from(users);
    const insertCredential = (userId: string, login: string) =>
      db.insert(authCredentials).values({ userId, login, passwordHash: "x" });
    await expect(insertCredential(bob?.id ?? "", "Bob")).rejects.toThrow();
    await expect(insertCredential(bob?.id ?? "", "ab")).rejects.toThrow();
    await expect(insertCredential(bob?.id ?? "", "a".repeat(41))).rejects.toThrow();
    await expect(insertCredential(bob?.id ?? "", "bob")).resolves.toBeDefined();
    await insertUser("Cy");
    const cy = (await db.select().from(users)).find((user) => user.displayName === "Cy");
    await expect(insertCredential(cy?.id ?? "", "bob")).rejects.toThrow();
  });
});

describe("signInWithPassword", () => {
  beforeEach(async () => {
    await auth.createFirstAdmin(anonymous, admin);
  });

  test("unknown login, wrong password and deactivated member answer the identical error", async () => {
    await db.insert(users).values({ displayName: "Off", profile: "member", active: false });
    const [off] = await db.select().from(users).where(eq(users.displayName, "Off"));
    await db.insert(authCredentials).values({
      userId: off?.id ?? "",
      login: "off",
      passwordHash: (await db.select().from(authCredentials))[0]?.passwordHash ?? "",
    });

    const errors: unknown[] = [];
    for (const input of [
      { login: "nobody", password: admin.password },
      { login: "ada", password: "not the password!" },
      { login: "off", password: admin.password },
    ]) {
      errors.push(await auth.signInWithPassword(anonymous, input).catch((error) => error));
    }
    for (const error of errors) {
      expect(error).toBeInstanceOf(InvalidCredentialsError);
      expect((error as Error).message).toBe("Login or password is incorrect");
    }
    expect(new Set(errors.map((error) => (error as Error).message)).size).toBe(1);
    expect(await count(authSessions)).toBe(0);
  });

  test("the login is matched ignoring case and surrounding spaces", async () => {
    await expect(
      auth.signInWithPassword(anonymous, { login: " ADA ", password: admin.password }),
    ).resolves.toBeDefined();
  });

  test("the limiter refuses sign-in after the allowed attempts, even with the right password", async () => {
    for (let i = 0; i < ATTEMPT_LIMIT.max; i++) {
      await expect(
        auth.signInWithPassword(anonymous, { login: "ada", password: "wrong password!!" }),
      ).rejects.toBeInstanceOf(InvalidCredentialsError);
    }
    await expect(
      auth.signInWithPassword(anonymous, { login: "ada", password: admin.password }),
    ).rejects.toBeInstanceOf(RateLimitedError);
    expect(await count(authSessions)).toBe(0);
    at(ATTEMPT_LIMIT.windowSeconds);
    await expect(
      auth.signInWithPassword(anonymous, { login: "ada", password: admin.password }),
    ).resolves.toBeDefined();
  });

  test("another login is not affected by the attempts on ada", async () => {
    for (let i = 0; i < ATTEMPT_LIMIT.max + 1; i++) {
      await auth
        .signInWithPassword(anonymous, { login: "ada", password: "wrong password!!" })
        .catch(() => {});
    }
    await expect(
      auth.signInWithPassword(anonymous, { login: "other", password: "wrong password!!" }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
});

describe("sessions", () => {
  async function signedIn() {
    await auth.createFirstAdmin(anonymous, admin);
    const session = await auth.signInWithPassword(anonymous, {
      login: "ada",
      password: admin.password,
    });
    const principal = await auth.resolvePrincipal({ cookie: session.token });
    return { session, principal: principal as MemberPrincipal };
  }

  test("only the SHA-256 of the cookie token is stored", async () => {
    const { session } = await signedIn();
    const rows = await db.select().from(authSessions);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(sha256Hex(session.token));
    expect(rows[0]?.tokenHash).not.toBe(session.token);
    expect(JSON.stringify(rows)).not.toContain(session.token);
    expect(rows[0]?.expiresAt.getTime()).toBe(start + SESSION_LIFETIME_SECONDS * 1000);
  });

  test("the stored hash itself is not a valid cookie", async () => {
    const { session } = await signedIn();
    expect(await auth.resolvePrincipal({ cookie: sha256Hex(session.token) })).toEqual(anonymous);
  });

  test("unknown, missing and empty cookies resolve to anonymous", async () => {
    await signedIn();
    expect(await auth.resolvePrincipal({ cookie: "unknown" })).toEqual(anonymous);
    expect(await auth.resolvePrincipal({ cookie: "" })).toEqual(anonymous);
    expect(await auth.resolvePrincipal({ cookie: undefined })).toEqual(anonymous);
  });

  test("an expired session resolves to anonymous", async () => {
    const { session } = await signedIn();
    at(SESSION_LIFETIME_SECONDS - 1);
    expect((await auth.resolvePrincipal({ cookie: session.token })).kind).toBe("member");
    at(SESSION_LIFETIME_SECONDS);
    expect(await auth.resolvePrincipal({ cookie: session.token })).toEqual(anonymous);
  });

  test("a revoked session resolves to anonymous and the revocation is journaled", async () => {
    const { session, principal } = await signedIn();
    await auth.revokeSession(principal, { token: session.token });
    expect(await auth.resolvePrincipal({ cookie: session.token })).toEqual(anonymous);
    expect(await count(authSessions)).toBe(0);
    expect((await db.select().from(authEvents)).map((event) => event.kind)).toContain("signed_out");
  });

  test("a member cannot revoke the session of another member", async () => {
    const { session, principal } = await signedIn();
    const other: MemberPrincipal = {
      ...principal,
      member: { ...principal.member, userId: "00000000-0000-0000-0000-000000000000" },
    };
    await auth.revokeSession(other, { token: session.token });
    expect((await auth.resolvePrincipal({ cookie: session.token })).kind).toBe("member");
  });

  test("revoking requires a member", async () => {
    const { session } = await signedIn();
    await expect(auth.revokeSession(anonymous, { token: session.token })).rejects.toThrow(
      "Authentication required",
    );
  });

  test("a deactivated member resolves to anonymous", async () => {
    const { session, principal } = await signedIn();
    await db.update(users).set({ active: false }).where(eq(users.id, principal.member.userId));
    expect(await auth.resolvePrincipal({ cookie: session.token })).toEqual(anonymous);
  });

  test("createSession: a member opens a session for themselves, not for another member", async () => {
    const { principal } = await signedIn();
    const fresh = await auth.createSession(principal, { userId: principal.member.userId });
    expect((await auth.resolvePrincipal({ cookie: fresh.token })).kind).toBe("member");

    const member: MemberPrincipal = {
      ...principal,
      member: {
        ...principal.member,
        userId: "11111111-1111-1111-1111-111111111111",
        profile: "member",
      },
    };
    await expect(
      auth.createSession(member, { userId: principal.member.userId }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      auth.createSession(anonymous, { userId: principal.member.userId }),
    ).rejects.toThrow("Authentication required");
  });

  test("createSession refuses an unknown or deactivated target with not found", async () => {
    const { principal } = await signedIn();
    await expect(
      auth.createSession(principal, { userId: "22222222-2222-2222-2222-222222222222" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await db.insert(users).values({ displayName: "Off", profile: "member", active: false });
    const [off] = await db.select().from(users).where(eq(users.displayName, "Off"));
    await expect(auth.createSession(principal, { userId: off?.id ?? "" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  test("two sign-ins give two different tokens", async () => {
    const { session } = await signedIn();
    const second = await auth.signInWithPassword(anonymous, {
      login: "ada",
      password: admin.password,
    });
    expect(second.token).not.toBe(session.token);
    expect(second.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe("sessionCookie", () => {
  const session = { token: "t", expiresAt: new Date("2026-01-08T00:00:00Z") };

  test("is httpOnly and sameSite=lax, secure in production only", () => {
    expect(sessionCookie(session, { production: true })).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      value: "t",
    });
    expect(sessionCookie(session, { production: false })).toMatchObject({
      httpOnly: true,
      sameSite: "lax",
      secure: false,
    });
  });
});
