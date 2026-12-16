import { anonymous, type Principal, SESSION_COOKIE_NAME } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { createAccountActions } from "./account-actions";

const SECRET = "a setup secret of 24 chars+";
const { auth, newMember, reset, close } = await createTestAuth({ setupSecret: SECRET });
afterAll(close);

const password = "correct horse battery";
let session = "";
let principal: Principal = anonymous;

const actions = createAccountActions({
  auth,
  principal: async () => principal,
  cookies: async () => ({
    get: (name) => (name === SESSION_COOKIE_NAME ? { value: session } : undefined),
  }),
});

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const change = (values: Record<string, string> = {}) =>
  actions.changePassword(
    form({
      currentPassword: password,
      password: "another long password",
      passwordConfirmation: "another long password",
      ...values,
    }),
  );

beforeEach(async () => {
  await reset();
  await auth.createFirstAdmin(anonymous, {
    setupSecret: SECRET,
    login: "ada",
    displayName: "Ada",
    password,
  });
  session = (await auth.signInWithPassword(anonymous, { login: "ada", password })).token;
  principal = await auth.resolvePrincipal({ cookie: session });
});

describe("rename", () => {
  test("saves, or shows the field error with the typed name", async () => {
    await newMember("Grace");
    expect(await actions.rename(form({ displayName: "ada" }))).toEqual({});
    expect(await actions.rename(form({ displayName: "GRACE" }))).toEqual({
      error: "This name is already taken",
      value: "GRACE",
    });
    expect(await actions.rename(form({ displayName: " " }))).toMatchObject({
      error: "Use 1 to 60 characters",
    });
  });
});

describe("changePassword", () => {
  test("keeps the session of the cookie", async () => {
    const other = await auth.signInWithPassword(anonymous, { login: "ada", password });
    expect(await change()).toEqual({ errors: {} });
    expect((await auth.resolvePrincipal({ cookie: session })).kind).toBe("member");
    expect(await auth.resolvePrincipal({ cookie: other.token })).toEqual(anonymous);
  });

  test("refuses a short password and a mismatch without counting an attempt", async () => {
    for (let i = 0; i < 6; i++) {
      expect(await change({ password: "short" })).toEqual({
        errors: { password: "Use at least 12 characters" },
      });
      expect(await change({ passwordConfirmation: "something else" })).toEqual({
        errors: { passwordConfirmation: "Passwords do not match" },
      });
    }
    expect(await change()).toEqual({ errors: {} });
  });

  test("shows a wrong current password under its field, then the limit on the sixth", async () => {
    for (let i = 0; i < 5; i++) {
      expect(await change({ currentPassword: "wrong password!" })).toEqual({
        errors: { currentPassword: "The current password is incorrect" },
      });
    }
    expect(await change()).toEqual({
      errors: { currentPassword: "Too many attempts, try again later" },
    });
  });
});

describe("tokens", () => {
  test("creates with name and scope, answers the plaintext and revokes", async () => {
    const created = await actions.createToken(form({ name: "ci", scope: "read_only" }));
    expect(created).toEqual({ token: expect.stringMatching(/^kb_/) });
    const [row] = await auth.listTokens(principal);
    expect(row).toMatchObject({ name: "ci", scope: "read_only" });

    await actions.revokeToken(row?.id ?? "");
    expect(await auth.listTokens(principal)).toEqual([]);
  });

  test("shows the error of a name refused", async () => {
    expect(await actions.createToken(form({ name: " ", scope: "read_only" }))).toEqual({
      error: "Use 1 to 60 characters",
    });
  });
});
