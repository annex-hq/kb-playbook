// The scenarios of "Accounts and access" at the level of the services, on members who join the way
// the product lets them: the first admin, then invitations.
import { authEvents, authInvitations, authTokens, settings, users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { asc, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import {
  AuthenticationError,
  ForbiddenError,
  InvalidCredentialsError,
  RateLimitedError,
  TakenError,
  ValidationError,
} from "./errors.ts";
import { anonymous, type MemberPrincipal, type Principal, type Profile } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createAuth } from "./service.ts";

const { db, reset, close } = await createTestDb();
afterAll(close);

const SECRET = "a setup secret of 24 chars+";
const password = "correct horse battery";
const newPassword = "another long password";
const start = new Date("2026-01-01T00:00:00Z").getTime();
let now = new Date(start);
const clock = () => now;
const auth = createAuth({ db, limit: createRateLimiter(db, clock), setupSecret: SECRET, clock });

type Joined = { principal: MemberPrincipal; userId: string; session: string; login: string };

let ada: Joined;
let clients = 0;

async function signIn(login: string, secret = password) {
  return (await auth.signInWithPassword(anonymous, { login, password: secret })).token;
}
const bySession = (cookie: string) => auth.resolvePrincipal({ cookie });
const byToken = (token: string) => auth.resolvePrincipal({ authorization: `Bearer ${token}` });

async function joined(session: string, login: string): Promise<Joined> {
  const principal = (await bySession(session)) as MemberPrincipal;
  return { principal, userId: principal.member.userId, session, login };
}

/** Accepts the link `token` as `name`, from a client of its own unless one is given. */
function accept(token: string, name: string, clientKey = `client-${++clients}`) {
  return auth.acceptInvitation(anonymous, {
    token,
    login: name.toLowerCase(),
    displayName: name,
    password,
    clientKey,
  });
}

async function join(name: string, profile: Profile = "member") {
  const { token } = await auth.createInvitation(ada.principal, { profile });
  return joined((await accept(token, name)).token, name.toLowerCase());
}

beforeEach(async () => {
  await reset();
  now = new Date(start);
  await auth.createFirstAdmin(anonymous, {
    setupSecret: SECRET,
    login: "ada",
    displayName: "Ada",
    password,
  });
  ada = await joined(await signIn("ada"), "ada");
});

/** The journal lines written since the call of this function. */
async function journal() {
  const read = async () =>
    (await db.select().from(authEvents).orderBy(asc(authEvents.createdAt))).map(
      (event) => [event.id, event.kind, event.userId] as const,
    );
  const seen = new Set((await read()).map(([id]) => id));
  return async () =>
    (await read()).filter(([id]) => !seen.has(id)).map(([, kind, userId]) => [kind, userId]);
}

const accounts = () => db.select().from(users);
const isValid = (token: string) => auth.invitationIsValid(anonymous, { token });
const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (error: unknown) => error,
  );

describe("invitations", () => {
  test("S1: an admin invites with a profile, gets the link once and sees it pending", async () => {
    const written = await journal();

    const created = await auth.createInvitation(ada.principal, { profile: "admin" });

    expect(created.token).toEqual(expect.any(String));
    const pending = await auth.listInvitations(ada.principal);
    expect(pending).toMatchObject([{ id: created.id, profile: "admin", invitedBy: "Ada" }]);
    expect(JSON.stringify([pending, await db.select().from(authInvitations)])).not.toContain(
      created.token,
    );
    expect(await written()).toEqual([["invitation_created", ada.userId]]);
  });

  test.each(["unknown", "malformed", "used", "expired", "revoked"])(
    "S3: an %s link gives the one error and creates nothing",
    async (kind) => {
      const created = await auth.createInvitation(ada.principal, {});
      let { token } = created;
      if (kind === "unknown") token = "A".repeat(43);
      if (kind === "malformed") token = "not a token!";
      if (kind === "used") await accept(token, "First");
      if (kind === "revoked") await auth.revokeInvitation(ada.principal, { id: created.id });
      if (kind === "expired") now = created.expiresAt;
      const before = await accounts();
      const written = await journal();

      expect(await isValid(token)).toBe(false);
      const error = await refusal(accept(token, "Grace"));

      expect(error).toBeInstanceOf(ValidationError);
      expect(error).toMatchObject({
        message: "This invitation is no longer valid",
        fields: ["token"],
      });
      expect(await accounts()).toEqual(before);
      expect(await written()).toEqual([]);
    },
  );

  test("S4: two simultaneous submissions of one link create one account", async () => {
    const { token } = await auth.createInvitation(ada.principal, {});
    const written = await journal();

    const results = await Promise.allSettled([accept(token, "Grace"), accept(token, "Linus")]);

    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")?.reason).toMatchObject({
      message: "This invitation is no longer valid",
      fields: ["token"],
    });
    expect(await accounts()).toHaveLength(2);
    expect((await written()).map(([kind]) => kind)).toEqual(["invitation_accepted"]);
  });

  test.each([
    ["login", { login: "ada", displayName: "Grace" }],
    ["displayName", { login: "grace", displayName: "aDA" }],
  ])("S5: a taken %s is a field error that keeps the link valid", async (field, input) => {
    const { token } = await auth.createInvitation(ada.principal, {});
    const written = await journal();

    const error = await refusal(
      auth.acceptInvitation(anonymous, { token, password, clientKey: "c", ...input }),
    );

    expect(error).toBeInstanceOf(TakenError);
    expect(error).toMatchObject({ fields: [field] });
    expect(await accounts()).toHaveLength(1);
    expect(await written()).toEqual([]);
    expect(await isValid(token)).toBe(true);

    const session = await accept(token, "Grace");
    const grace = await joined(session.token, "grace");
    expect(await written()).toEqual([["invitation_accepted", grace.userId]]);
  });

  test("S7: a revoked invitation's link is invalid, and revoking again journals nothing", async () => {
    const bob = await join("Bob", "admin");
    const { id, token } = await auth.createInvitation(ada.principal, {});
    expect(await isValid(token)).toBe(true);
    const written = await journal();

    await auth.revokeInvitation(bob.principal, { id });
    await auth.revokeInvitation(bob.principal, { id });

    expect(await isValid(token)).toBe(false);
    expect(await auth.listInvitations(ada.principal)).toEqual([]);
    await expect(accept(token, "Grace")).rejects.toMatchObject({ fields: ["token"] });
    expect(await written()).toEqual([["invitation_revoked", bob.userId]]);
  });

  test("S8: a link stays valid once its issuer is deactivated", async () => {
    const bob = await join("Bob", "admin");
    const { token } = await auth.createInvitation(bob.principal, {});

    await auth.deactivateMember(ada.principal, { userId: bob.userId });

    expect(await isValid(token)).toBe(true);
    await expect(accept(token, "Grace")).resolves.toHaveProperty("token");
  });

  test("S19: the sixth submission of a client in 15 minutes is refused before the link is checked", async () => {
    const { token } = await auth.createInvitation(ada.principal, {});
    for (let i = 0; i < 5; i++) {
      await expect(accept("unknown", "Grace", "203.0.113.1")).rejects.toBeInstanceOf(
        ValidationError,
      );
    }

    // Valid or not, the link is not looked at.
    for (const link of ["unknown", token]) {
      await expect(accept(link, "Grace", "203.0.113.1")).rejects.toBeInstanceOf(RateLimitedError);
    }
    expect(await accounts()).toHaveLength(1);
    expect(await isValid(token)).toBe(true);

    now = new Date(start + 15 * 60 * 1000);
    await expect(accept(token, "Grace", "203.0.113.1")).resolves.toHaveProperty("token");
  });
});

describe("own account", () => {
  /** The name of Ada and the row version Postgres gives it: a write changes the version. */
  const adaRow = async () =>
    (
      await db
        .select({ name: users.displayName, version: sql<string>`xmin::text` })
        .from(users)
        .where(eq(users.id, ada.userId))
    )[0];

  test("S9: a member changes their name or its case, not to a taken one, and an identical one writes nothing", async () => {
    await join("Grace");
    const written = await journal();
    const rename = (displayName: string) => auth.changeDisplayName(ada.principal, { displayName });

    await rename("Countess");
    expect((await adaRow())?.name).toBe("Countess");
    await rename("COUNTESS");
    expect((await adaRow())?.name).toBe("COUNTESS");
    await expect(rename("grace")).rejects.toBeInstanceOf(TakenError);
    const before = await adaRow();
    await rename("COUNTESS");
    expect(await adaRow()).toEqual(before);
    // A change of name has no journal event (docs/authentication.md).
    expect(await written()).toEqual([]);
  });

  test("S10: a new password revokes other sessions and all tokens, keeps this one and is journaled", async () => {
    const other = await signIn("ada");
    const tokens = [];
    for (const scope of ["full_access", "read_only"] as const) {
      tokens.push((await auth.createToken(ada.principal, { name: scope, scope })).token);
    }
    const written = await journal();

    await auth.changePassword(ada.principal, {
      currentPassword: password,
      newPassword,
      sessionToken: ada.session,
    });

    expect((await bySession(ada.session)).kind).toBe("member");
    expect(await bySession(other)).toEqual(anonymous);
    for (const token of tokens) expect(await byToken(token)).toEqual(anonymous);
    expect(await auth.listTokens(ada.principal)).toEqual([]);
    expect(await written()).toEqual([["password_changed", ada.userId]]);
    await expect(signIn("ada")).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(signIn("ada", newPassword)).resolves.toEqual(expect.any(String));
  });

  test("S12: a member creates a token shown once, lists it and revokes it", async () => {
    const written = await journal();

    const { id, token } = await auth.createToken(ada.principal, {
      name: "laptop",
      scope: "read_only",
    });

    const list = await auth.listTokens(ada.principal);
    expect(list).toMatchObject([{ id, name: "laptop", scope: "read_only" }]);
    expect(JSON.stringify([list, await db.select().from(authTokens)])).not.toContain(token);
    await auth.revokeToken(ada.principal, { id });
    await auth.revokeToken(ada.principal, { id });
    expect(await auth.listTokens(ada.principal)).toEqual([]);
    expect(await byToken(token)).toEqual(anonymous);
    expect(await written()).toEqual([
      ["token_created", ada.userId],
      ["token_revoked", ada.userId],
    ]);
  });

  test.each(["full_access", "read_only"] as const)(
    "S20: a %s token cannot create a token or change the password",
    async (scope) => {
      const { token } = await auth.createToken(ada.principal, { name: scope, scope });
      const principal = await auth.requirePrincipal({
        surface: "api",
        authorization: `Bearer ${token}`,
      });
      const written = await journal();

      await expect(
        auth.createToken(principal, { name: "more", scope: "full_access" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(
        auth.changePassword(principal, {
          currentPassword: password,
          newPassword,
          sessionToken: ada.session,
        }),
      ).rejects.toBeInstanceOf(ForbiddenError);

      expect(await auth.listTokens(ada.principal)).toHaveLength(1);
      expect(await written()).toEqual([]);
      await expect(signIn("ada")).resolves.toEqual(expect.any(String));
    },
  );
});

describe("members", () => {
  let bob: Joined;
  let token = "";
  beforeEach(async () => {
    bob = await join("Bob");
    token = (await auth.createToken(bob.principal, { name: "cli", scope: "full_access" })).token;
  });

  /** What deactivation must not delete; `last_used_at` moves with every use. */
  const kept = async () => [
    await db.execute(sql`select user_id, login, password_hash from auth_credentials order by 1`),
    await db.execute(sql`select token_hash, user_id, expires_at from auth_sessions order by 1`),
    (await db.select().from(authTokens)).map(({ lastUsedAt: _, ...row }) => row),
    (await accounts()).map((user) => user.id).sort(),
  ];

  test("S13: a deactivated member cannot sign in, resolves to anonymous and loses nothing", async () => {
    const before = await kept();
    const written = await journal();

    await auth.deactivateMember(ada.principal, { userId: bob.userId });

    expect(await written()).toEqual([["member_deactivated", bob.userId]]);
    const refused = await refusal(signIn("bob"));
    expect(refused).toBeInstanceOf(InvalidCredentialsError);
    expect(refused).toEqual(await refusal(signIn("bob", "wrong password!")));
    expect(await bySession(bob.session)).toEqual(anonymous);
    expect(await byToken(token)).toEqual(anonymous);
    expect(await kept()).toEqual(before);
  });

  test("S14: a reactivated member signs in again and their tokens work", async () => {
    await auth.deactivateMember(ada.principal, { userId: bob.userId });
    const written = await journal();

    await auth.reactivateMember(ada.principal, { userId: bob.userId });

    expect(await written()).toEqual([["member_reactivated", bob.userId]]);
    await expect(signIn("bob")).resolves.toEqual(expect.any(String));
    expect(await byToken(token)).toMatchObject({ member: { userId: bob.userId } });
  });

  test("S15: an admin cannot deactivate themselves", async () => {
    const written = await journal();

    await expect(
      auth.deactivateMember(ada.principal, { userId: ada.userId }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect((await bySession(ada.session)).kind).toBe("member");
    expect(await written()).toEqual([]);
  });

  test("S16: of two admins deactivating each other at once, one is refused and one stays active", async () => {
    const grace = await join("Grace", "admin");
    const written = await journal();

    const results = await Promise.allSettled([
      auth.deactivateMember(ada.principal, { userId: grace.userId }),
      auth.deactivateMember(grace.principal, { userId: ada.userId }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((r) => r.status === "rejected")?.reason).toBeInstanceOf(ForbiddenError);
    const activeAdmins = (await accounts()).filter((u) => u.profile === "admin" && u.active);
    expect(activeAdmins).toHaveLength(1);
    expect((await written()).map(([kind]) => kind)).toEqual(["member_deactivated"]);
  });

  test("S17: repeating a deactivation or a reactivation is no error and no new event", async () => {
    let written = await journal();
    await auth.reactivateMember(ada.principal, { userId: bob.userId });
    expect(await written()).toEqual([]);

    await auth.deactivateMember(ada.principal, { userId: bob.userId });
    written = await journal();
    await auth.deactivateMember(ada.principal, { userId: bob.userId });
    expect(await written()).toEqual([]);
  });
});

describe("admin services", () => {
  type Target = { invitationId: string; userId: string };
  const services: Record<string, (principal: Principal, target: Target) => Promise<unknown>> = {
    createInvitation: (principal) => auth.createInvitation(principal, {}),
    listInvitations: (principal) => auth.listInvitations(principal),
    revokeInvitation: (principal, { invitationId }) =>
      auth.revokeInvitation(principal, { id: invitationId }),
    listMembers: (principal) => auth.listMembers(principal),
    deactivateMember: (principal, { userId }) => auth.deactivateMember(principal, { userId }),
    reactivateMember: (principal, { userId }) => auth.reactivateMember(principal, { userId }),
    getInvitationValidityDays: (principal) => auth.getInvitationValidityDays(principal),
    setInvitationValidityDays: (principal) =>
      auth.setInvitationValidityDays(principal, { days: 5 }),
  };

  // Each identity as a request resolves it.
  const refused: [string, () => Promise<Principal>, new () => Error][] = [
    ["an anonymous caller", async () => anonymous, AuthenticationError],
    ["a member", async () => (await join("Eve")).principal, ForbiddenError],
    [
      "a read_only token of an admin",
      async () => {
        const input = { name: "ci", scope: "read_only" } as const;
        return byToken((await auth.createToken(ada.principal, input)).token);
      },
      ForbiddenError,
    ],
    [
      "a deactivated member",
      async () => {
        const eve = await join("Eve");
        await auth.deactivateMember(ada.principal, { userId: eve.userId });
        return bySession(eve.session);
      },
      AuthenticationError,
    ],
  ];

  async function target(): Promise<Target> {
    const bob = await join("Bob");
    const { id } = await auth.createInvitation(ada.principal, {});
    return { invitationId: id, userId: bob.userId };
  }
  const state = async () => [
    await accounts(),
    await db.select().from(authInvitations),
    await db.select().from(settings),
  ];

  describe.each(Object.entries(services))("%s", (name, call) => {
    test.each(refused)("is refused to %s", async (_who, principalOf, error) => {
      const on = await target();
      // Something for a reactivation to change.
      if (name === "reactivateMember") {
        await auth.deactivateMember(ada.principal, { userId: on.userId });
      }
      const principal = await principalOf();
      const before = await state();
      const written = await journal();

      await expect(call(principal, on)).rejects.toBeInstanceOf(error);

      expect(await state()).toEqual(before);
      expect(await written()).toEqual([]);
    });

    test("is accepted for an admin", async () => {
      const on = await target();
      await expect(call(ada.principal, on)).resolves.not.toThrow();
    });
  });
});
