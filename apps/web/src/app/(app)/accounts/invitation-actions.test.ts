import { AuthenticationError, anonymous, ForbiddenError, type Principal } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { afterAll, beforeEach, expect, test } from "vitest";
import { createInvitationActions } from "./invitation-actions";

const { auth, newMember, reset, close } = await createTestAuth();
afterAll(close);
beforeEach(reset);

const actions = (principal: Principal) =>
  createInvitationActions({
    auth,
    principal: async () => principal,
    appUrl: "https://kb.example.test",
  });
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

test("create invites with the chosen profile and answers the link of APP_URL", async () => {
  const admin = await newMember("Ada", "admin");
  const { link } = await actions(admin).create(form({ profile: "admin" }));

  expect(link).toMatch(/^https:\/\/kb\.example\.test\/invitation\/[A-Za-z0-9_-]{43}$/);
  const pending = await auth.listInvitations(admin);
  expect(pending).toMatchObject([{ profile: "admin", invitedBy: "Ada" }]);
  expect(JSON.stringify(pending)).not.toContain(link.split("/").at(-1));
});

test("create without a profile invites a member", async () => {
  const admin = await newMember("Ada", "admin");
  await actions(admin).create(form({}));
  expect(await auth.listInvitations(admin)).toMatchObject([{ profile: "member" }]);
});

test("revoke removes the invitation", async () => {
  const admin = await newMember("Ada", "admin");
  const { id } = await auth.createInvitation(admin, {});
  await actions(admin).revoke(id);
  expect(await auth.listInvitations(admin)).toEqual([]);
});

test("a member and an anonymous caller can neither create nor revoke", async () => {
  const admin = await newMember("Ada", "admin");
  const { id } = await auth.createInvitation(admin, {});
  for (const [principal, error] of [
    [await newMember("Bob"), ForbiddenError],
    [anonymous, AuthenticationError],
  ] as const) {
    await expect(actions(principal).create(form({}))).rejects.toBeInstanceOf(error);
    await expect(actions(principal).revoke(id)).rejects.toBeInstanceOf(error);
  }
  expect(await auth.listInvitations(admin)).toHaveLength(1);
});

test("setValidity saves the days for the next invitations", async () => {
  const admin = await newMember("Ada", "admin");
  expect(await actions(admin).setValidity(form({ days: "7" }))).toEqual({});
  expect(await auth.getInvitationValidityDays(admin)).toBe(7);
});

test("setValidity answers a field error and keeps the typed value", async () => {
  const admin = await newMember("Ada", "admin");
  for (const days of ["", "0", "31", "2.5", "a week"]) {
    expect(await actions(admin).setValidity(form({ days }))).toEqual({
      error: "Enter a whole number of days from 1 to 30",
      value: days,
    });
  }
  expect(await auth.getInvitationValidityDays(admin)).toBe(3);
});

test("a member cannot change the validity", async () => {
  const bob = await newMember("Bob");
  await expect(actions(bob).setValidity(form({ days: "7" }))).rejects.toBeInstanceOf(
    ForbiddenError,
  );
});
