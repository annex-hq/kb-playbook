import { AuthenticationError, anonymous, ForbiddenError, type Principal } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { afterAll, beforeEach, expect, test } from "vitest";
import { createMemberActions } from "./member-actions";

const { auth, newMember, reset, close } = await createTestAuth();
afterAll(close);
beforeEach(reset);

const actions = (principal: Principal) =>
  createMemberActions({ auth, principal: async () => principal });

test("deactivate then reactivate change the state of the member", async () => {
  const admin = await newMember("Ada", "admin");
  const { member } = await newMember("Bob");
  const bob = async () => (await auth.listMembers(admin)).find((m) => m.userId === member.userId);

  await actions(admin).deactivate(member.userId);
  expect(await bob()).toMatchObject({ active: false });
  await actions(admin).reactivate(member.userId);
  expect(await bob()).toMatchObject({ active: true });
});

test("a member and an anonymous caller can neither deactivate nor reactivate", async () => {
  const admin = await newMember("Ada", "admin");
  const bob = await newMember("Bob");
  for (const [principal, error] of [
    [bob, ForbiddenError],
    [anonymous, AuthenticationError],
  ] as const) {
    await expect(actions(principal).deactivate(admin.member.userId)).rejects.toBeInstanceOf(error);
    await expect(actions(principal).reactivate(admin.member.userId)).rejects.toBeInstanceOf(error);
  }
  expect(await auth.listMembers(admin)).toMatchObject([{ active: true }, { active: true }]);
});
