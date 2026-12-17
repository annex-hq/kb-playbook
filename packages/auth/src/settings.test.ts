import { authEvents, settings, users } from "@annex-hq/database";
import { createTestDb } from "@annex-hq/database/testing";
import { afterAll, beforeEach, expect, test } from "vitest";
import { AuthenticationError, ForbiddenError, ValidationError } from "./errors.ts";
import { anonymous, type MemberPrincipal, type Profile } from "./principal.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { createAuth } from "./service.ts";

const { db, reset, close } = await createTestDb();
afterAll(close);
beforeEach(reset);

const now = new Date("2026-01-01T00:00:00Z");
const day = 24 * 3600 * 1000;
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

const events = async () => (await db.select().from(authEvents)).map((e) => [e.kind, e.userId]);

test("an invitation is valid 3 days until an admin changes the setting", async () => {
  const ada = await newMember("Ada", "admin");
  expect(await auth.getInvitationValidityDays(ada)).toBe(3);
  const { expiresAt } = await auth.createInvitation(ada, {});
  expect(expiresAt).toEqual(new Date(now.getTime() + 3 * day));
});

test("a changed validity applies to new invitations only and is journaled", async () => {
  const ada = await newMember("Ada", "admin");
  const before = await auth.createInvitation(ada, {});

  await auth.setInvitationValidityDays(ada, { days: 10 });
  await auth.setInvitationValidityDays(ada, { days: 30 });
  const after = await auth.createInvitation(ada, {});

  expect(await auth.getInvitationValidityDays(ada)).toBe(30);
  expect(after.expiresAt).toEqual(new Date(now.getTime() + 30 * day));
  const pending = await auth.listInvitations(ada);
  expect(pending.find(({ id }) => id === before.id)?.expiresAt).toEqual(before.expiresAt);
  const changes = (await events()).filter(([kind]) => kind === "invitation_validity_changed");
  expect(changes).toEqual([
    ["invitation_validity_changed", ada.member.userId],
    ["invitation_validity_changed", ada.member.userId],
  ]);
});

test("the value already in place writes nothing", async () => {
  const ada = await newMember("Ada", "admin");
  await auth.setInvitationValidityDays(ada, { days: 3 });
  expect(await db.select().from(settings)).toEqual([]);
  expect(await events()).toEqual([]);
});

test.each([0, -1, 31, 1.5, Number.NaN])("refuses %s days", async (days) => {
  const ada = await newMember("Ada", "admin");
  await expect(auth.setInvitationValidityDays(ada, { days })).rejects.toBeInstanceOf(
    ValidationError,
  );
  expect(await db.select().from(settings)).toEqual([]);
  expect(await events()).toEqual([]);
});

test("only an admin reads or changes the validity", async () => {
  const bob = await newMember("Bob");
  const ada = await newMember("Ada", "admin");
  const readOnly: MemberPrincipal = {
    ...ada,
    credential: { kind: "token", scope: "read_only" },
  };
  for (const [principal, error] of [
    [anonymous, AuthenticationError],
    [bob, ForbiddenError],
    [readOnly, ForbiddenError],
  ] as const) {
    await expect(auth.getInvitationValidityDays(principal)).rejects.toBeInstanceOf(error);
    await expect(auth.setInvitationValidityDays(principal, { days: 5 })).rejects.toBeInstanceOf(
      error,
    );
  }
  expect(await db.select().from(settings)).toEqual([]);
});
