import { authEvents, authTokens, users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { sha256Hex } from "./crypto.ts";
import {
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
  RateLimitedError,
  ValidationError,
} from "./errors.ts";
import { anonymous, type MemberPrincipal } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { BEARER_FAILURE_LIMIT, createAuth } from "./service.ts";

const { db, reset, close } = await createTestDb();
afterAll(close);
beforeEach(reset);

const start = new Date("2026-01-01T00:00:00Z").getTime();
let now = new Date(start);
beforeEach(() => {
  now = new Date(start);
});
const clock = () => now;
const auth = createAuth({
  db,
  limit: createRateLimiter(db, clock),
  setupSecret: undefined,
  clock,
});

async function newMember(displayName: string, active = true) {
  const [user] = await db
    .insert(users)
    .values({ displayName, profile: "member", active })
    .returning({ id: users.id });
  if (!user) throw new Error("no user");
  const principal: MemberPrincipal = {
    kind: "member",
    member: { userId: user.id, displayName, profile: "member" },
    credential: { kind: "session" },
  };
  return principal;
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}`, clientKey: "1.2.3.4" });

describe("createToken", () => {
  test("returns the plaintext once, resolves to the member with its scope and stores only the hash", async () => {
    const ada = await newMember("Ada");
    const created = await auth.createToken(ada, { name: "  laptop ", scope: "read_only" });

    expect(created.token).toMatch(/^kb_[A-Za-z0-9_-]{43}$/);
    expect(created).toMatchObject({ name: "laptop", scope: "read_only", revokedAt: null });
    expect(await auth.resolvePrincipal(bearer(created.token))).toEqual({
      kind: "member",
      member: ada.member,
      credential: { kind: "token", scope: "read_only" },
    });

    const rows = await db.select().from(authTokens);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.tokenHash).toBe(sha256Hex(created.token));
    expect(JSON.stringify(rows)).not.toContain(created.token);
    expect(JSON.stringify(await db.select().from(authEvents))).not.toContain(created.token);
    expect(JSON.stringify(await auth.listTokens(ada))).not.toContain(created.token);
  });

  test("refuses a token principal", async () => {
    const ada = await newMember("Ada");
    const { token } = await auth.createToken(ada, { name: "ci", scope: "full_access" });
    const viaToken = await auth.requirePrincipal({ surface: "api", ...bearer(token) });
    expect(viaToken.credential).toEqual({ kind: "token", scope: "full_access" });

    await expect(
      auth.createToken(viaToken, { name: "another", scope: "full_access" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.select().from(authTokens)).toHaveLength(1);
  });

  test("refuses an anonymous principal, an empty or long name and an unknown scope", async () => {
    const ada = await newMember("Ada");
    await expect(
      auth.createToken(anonymous, { name: "x", scope: "full_access" }),
    ).rejects.toBeInstanceOf(AuthenticationError);
    await expect(
      auth.createToken(ada, { name: "   ", scope: "full_access" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      auth.createToken(ada, { name: "x".repeat(61), scope: "full_access" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      auth.createToken(ada, { name: "x", scope: "admin" as "full_access" }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await db.select().from(authTokens)).toHaveLength(0);
  });

  test("the database refuses an unknown scope", async () => {
    const ada = await newMember("Ada");
    await expect(
      db.insert(authTokens).values({
        userId: ada.member.userId,
        name: "x",
        scope: "root" as "full_access",
        tokenHash: sha256Hex("x"),
      }),
    ).rejects.toThrow();
  });
});

describe("resolvePrincipal with a bearer", () => {
  test("a revoked token is anonymous", async () => {
    const ada = await newMember("Ada");
    const { token, id } = await auth.createToken(ada, { name: "a", scope: "full_access" });
    await auth.revokeToken(ada, { id });
    expect(await auth.resolvePrincipal(bearer(token))).toEqual(anonymous);
  });

  test("an unknown token and a malformed Authorization header are anonymous", async () => {
    const ada = await newMember("Ada");
    const { token } = await auth.createToken(ada, { name: "a", scope: "full_access" });
    const unknown = `kb_${"A".repeat(43)}`;
    for (const authorization of [
      `Bearer ${unknown}`,
      `Bearer ${token.slice(0, -1)}`,
      token,
      `Basic ${token}`,
      `Bearer ${token} extra`,
      "Bearer",
      "Bearer ",
      "",
    ]) {
      expect(await auth.resolvePrincipal({ authorization, clientKey: "k" })).toEqual(anonymous);
    }
  });

  test("a token of a deactivated member is anonymous", async () => {
    const ada = await newMember("Ada");
    const { token } = await auth.createToken(ada, { name: "a", scope: "full_access" });
    await db.update(users).set({ active: false }).where(eq(users.id, ada.member.userId));
    expect(await auth.resolvePrincipal(bearer(token))).toEqual(anonymous);
  });

  test("accepts the scheme in any case and records the last use", async () => {
    const ada = await newMember("Ada");
    const { token } = await auth.createToken(ada, { name: "a", scope: "full_access" });
    now = new Date(start + 3600_000);
    const principal = await auth.resolvePrincipal({ authorization: `bearer ${token}` });
    expect(principal.kind).toBe("member");
    const [row] = await db.select().from(authTokens);
    expect(row?.lastUsedAt).toEqual(now);
  });

  test("a failed bearer does not record a use", async () => {
    const ada = await newMember("Ada");
    const { token } = await auth.createToken(ada, { name: "a", scope: "full_access" });
    await auth.resolvePrincipal(bearer(`${token}x`));
    const [row] = await db.select().from(authTokens);
    expect(row?.lastUsedAt).toBeNull();
  });
});

describe("bearer and cookie", () => {
  async function withSession() {
    const ada = await newMember("Ada");
    const session = await auth.createSession(ada, { userId: ada.member.userId });
    return { ada, cookie: session.token };
  }

  test("a valid cookie alone gives the session principal", async () => {
    const { ada, cookie } = await withSession();
    expect(await auth.resolvePrincipal({ cookie })).toEqual({
      kind: "member",
      member: ada.member,
      credential: { kind: "session" },
    });
  });

  test("an invalid bearer with a valid cookie is anonymous", async () => {
    const { cookie } = await withSession();
    expect(
      await auth.resolvePrincipal({ cookie, authorization: `Bearer kb_${"A".repeat(43)}` }),
    ).toEqual(anonymous);
  });

  test("a valid bearer with a valid cookie gives the token principal", async () => {
    const { ada, cookie } = await withSession();
    const { token } = await auth.createToken(ada, { name: "a", scope: "read_only" });
    const principal = await auth.resolvePrincipal({ cookie, ...bearer(token) });
    expect(principal).toMatchObject({ credential: { kind: "token", scope: "read_only" } });
  });

  test("api and mcp never use the cookie", async () => {
    const { cookie } = await withSession();
    for (const surface of ["api", "mcp"] as const) {
      await expect(auth.requirePrincipal({ surface, cookie })).rejects.toBeInstanceOf(
        AuthenticationError,
      );
    }
    expect((await auth.requirePrincipal({ surface: "interface", cookie })).credential).toEqual({
      kind: "session",
    });
  });

  test("requirePrincipal refuses a call without a valid token", async () => {
    await expect(auth.requirePrincipal({ surface: "api" })).rejects.toBeInstanceOf(
      AuthenticationError,
    );
    await expect(
      auth.requirePrincipal({ surface: "mcp", authorization: "Bearer nope" }),
    ).rejects.toBeInstanceOf(AuthenticationError);
  });
});

describe("rate limit of failed bearers", () => {
  const invalid = (clientKey: string) => ({ authorization: "Bearer nope", clientKey });

  test("past the limit a client is rate limited, with the delay", async () => {
    for (let i = 0; i < BEARER_FAILURE_LIMIT.max; i++) {
      expect(await auth.resolvePrincipal(invalid("a"))).toEqual(anonymous);
    }
    const error = await auth.resolvePrincipal(invalid("a")).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as RateLimitedError).retryAfterSeconds).toBe(BEARER_FAILURE_LIMIT.windowSeconds);
  });

  test("another client is not limited, and the window ends", async () => {
    for (let i = 0; i <= BEARER_FAILURE_LIMIT.max; i++) {
      await auth.resolvePrincipal(invalid("a")).catch(() => undefined);
    }
    expect(await auth.resolvePrincipal(invalid("b"))).toEqual(anonymous);
    now = new Date(start + BEARER_FAILURE_LIMIT.windowSeconds * 1000);
    expect(await auth.resolvePrincipal(invalid("a"))).toEqual(anonymous);
  });

  test("valid tokens are not counted", async () => {
    const ada = await newMember("Ada");
    const { token } = await auth.createToken(ada, { name: "a", scope: "full_access" });
    for (let i = 0; i < BEARER_FAILURE_LIMIT.max * 2; i++) {
      expect((await auth.resolvePrincipal({ ...bearer(token) })).kind).toBe("member");
    }
  });
});

describe("listTokens and revokeToken", () => {
  test("list only the caller's active tokens, newest first", async () => {
    const ada = await newMember("Ada");
    const bob = await newMember("Bob");
    const first = await auth.createToken(ada, { name: "first", scope: "full_access" });
    now = new Date(start + 1000);
    await auth.createToken(ada, { name: "second", scope: "read_only" });
    await auth.createToken(bob, { name: "bob", scope: "full_access" });
    await auth.revokeToken(ada, { id: first.id });

    expect((await auth.listTokens(ada)).map((t) => t.name)).toEqual(["second"]);
    await expect(auth.listTokens(anonymous)).rejects.toBeInstanceOf(AuthenticationError);
  });

  test("a member cannot revoke another member's token; revoking twice keeps the first date", async () => {
    const ada = await newMember("Ada");
    const bob = await newMember("Bob");
    const { id, token } = await auth.createToken(ada, { name: "a", scope: "full_access" });

    await expect(auth.revokeToken(bob, { id })).rejects.toBeInstanceOf(NotFoundError);
    expect((await auth.resolvePrincipal(bearer(token))).kind).toBe("member");

    await auth.revokeToken(ada, { id });
    const [first] = await db.select().from(authTokens);
    now = new Date(start + 5000);
    await auth.revokeToken(ada, { id });
    const [second] = await db.select().from(authTokens);
    expect(second?.revokedAt).toEqual(first?.revokedAt);
  });

  test("an id that is not a uuid is not found", async () => {
    const ada = await newMember("Ada");
    await expect(auth.revokeToken(ada, { id: "nope" })).rejects.toBeInstanceOf(NotFoundError);
  });

  test("two tokens may have the same name", async () => {
    const ada = await newMember("Ada");
    await auth.createToken(ada, { name: "ci", scope: "full_access" });
    await auth.createToken(ada, { name: "ci", scope: "read_only" });
    expect((await auth.listTokens(ada)).map((t) => t.name)).toEqual(["ci", "ci"]);
  });

  test("a token principal cannot revoke tokens", async () => {
    const ada = await newMember("Ada");
    const { token, id } = await auth.createToken(ada, { name: "a", scope: "full_access" });
    const viaToken = await auth.requirePrincipal({ surface: "api", ...bearer(token) });
    await expect(auth.revokeToken(viaToken, { id })).rejects.toBeInstanceOf(ForbiddenError);
    expect((await auth.resolvePrincipal(bearer(token))).kind).toBe("member");
  });

  test("creation and revocation are journaled without secret", async () => {
    const ada = await newMember("Ada");
    const { id, token } = await auth.createToken(ada, { name: "a", scope: "full_access" });
    await auth.revokeToken(ada, { id });
    const events = await db.select().from(authEvents);
    expect(events.map((e) => e.kind)).toEqual(["token_created", "token_revoked"]);
    expect(JSON.stringify(events)).not.toContain(token);
  });
});
