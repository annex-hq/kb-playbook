// The wrong-password scenario of "Accounts and access" at the level of the screen actions.
import { anonymous, InvalidCredentialsError, SESSION_COOKIE_NAME } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { afterAll, expect, test } from "vitest";
import { createAccountActions } from "./account-actions";

const SECRET = "a setup secret of 24 chars+";
const { auth, reset, close } = await createTestAuth({ setupSecret: SECRET });
afterAll(close);

test("S11: each wrong current password counts, and the sixth attempt is refused as too many", async () => {
  await reset();
  const password = "correct horse battery";
  await auth.createFirstAdmin(anonymous, {
    setupSecret: SECRET,
    login: "ada",
    displayName: "Ada",
    password,
  });
  const session = (await auth.signInWithPassword(anonymous, { login: "ada", password })).token;
  const principal = await auth.resolvePrincipal({ cookie: session });
  const actions = createAccountActions({
    auth,
    principal: async () => principal,
    cookies: async () => ({
      get: (name) => (name === SESSION_COOKIE_NAME ? { value: session } : undefined),
    }),
  });
  const change = (currentPassword: string) => {
    const data = new FormData();
    data.set("currentPassword", currentPassword);
    data.set("password", "another long password");
    data.set("passwordConfirmation", "another long password");
    return actions.changePassword(data);
  };

  for (let attempt = 1; attempt <= 5; attempt++) {
    expect(await change("wrong password!")).toEqual({
      errors: { currentPassword: "The current password is incorrect" },
    });
  }
  // The right password no longer passes either, and changes nothing.
  expect(await change(password)).toEqual({
    errors: { currentPassword: "Too many attempts, try again later" },
  });
  await expect(
    auth.signInWithPassword(anonymous, { login: "ada", password: "another long password" }),
  ).rejects.toBeInstanceOf(InvalidCredentialsError);
});
