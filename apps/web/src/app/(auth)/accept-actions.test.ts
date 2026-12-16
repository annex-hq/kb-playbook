import { anonymous, SESSION_COOKIE_NAME } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { messages } from "../../messages/en";
import { type CookieJar, createAuthActions } from "./auth-actions";

const { auth, newMember, reset, close } = await createTestAuth();
afterAll(close);

let store = new Map<string, string>();
const jar: CookieJar = {
  get: (name) => (store.has(name) ? { value: store.get(name) as string } : undefined),
  set: (cookie) => store.set(cookie.name, cookie.value),
  delete: (name) => store.delete(name),
};
const actions = createAuthActions({
  auth,
  cookies: async () => jar,
  secure: false,
  clientKey: async () => "203.0.113.1",
});

let token = "";
beforeEach(async () => {
  await reset();
  store = new Map();
  ({ token } = await auth.createInvitation(await newMember("Ada", "admin"), {}));
});

const fields = {
  login: "grace",
  displayName: "Grace",
  password: "correct horse battery",
  passwordConfirmation: "correct horse battery",
};
const accept = (overrides: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ token, ...fields, ...overrides })) {
    data.set(name, value);
  }
  return actions.accept(data);
};
const principalOf = (cookie = store.get(SESSION_COOKIE_NAME)) => auth.resolvePrincipal({ cookie });

describe("accept", () => {
  test("creates the account, signs the invitee in and goes home", async () => {
    expect(await accept()).toEqual({ redirect: "/" });
    expect(await principalOf()).toMatchObject({
      kind: "member",
      member: { displayName: "Grace", profile: "member" },
    });
  });

  test("while signed in, revokes the previous session", async () => {
    const eve = await newMember("Eve");
    const previous = await auth.createSession(eve, { userId: eve.member.userId });
    store.set(SESSION_COOKIE_NAME, previous.token);

    expect(await accept()).toEqual({ redirect: "/" });

    expect(await principalOf(previous.token)).toEqual(anonymous);
    expect(await principalOf()).toMatchObject({ member: { displayName: "Grace" } });
  });

  test("keeps the previous session when the acceptance is refused", async () => {
    const eve = await newMember("Eve");
    const previous = await auth.createSession(eve, { userId: eve.member.userId });
    store.set(SESSION_COOKIE_NAME, previous.token);

    await accept({ displayName: "Eve" });

    expect(await principalOf()).toMatchObject({ member: { displayName: "Eve" } });
  });

  test("shows each field error and keeps what was typed, without any password", async () => {
    await accept();
    ({ token } = await auth.createInvitation(await newMember("Bob", "admin"), {}));
    store = new Map();
    const cases: [Record<string, string>, Record<string, string>][] = [
      [{ login: "grace", displayName: "Hopper" }, { login: "This login is already taken" }],
      [{ login: "hopper", displayName: "GRACE" }, { displayName: "This name is already taken" }],
      [{ login: "Grace Hopper" }, { login: messages.loginInvalid }],
    ];
    for (const [input, errors] of cases) {
      const outcome = await accept(input);
      expect(outcome).toMatchObject({ errors, values: { login: input.login } });
      expect(JSON.stringify(outcome)).not.toContain(fields.password);
    }
    expect(await accept({ login: "hopper", displayName: "g".repeat(61) })).toMatchObject({
      errors: { displayName: "Use 1 to 60 characters" },
    });
    expect(store.size).toBe(0);
  });

  test("answers that the link is invalid", async () => {
    expect(await accept({ token: "unknown" })).toEqual({
      errors: {},
      values: {},
      linkInvalid: true,
    });
    expect(store.size).toBe(0);
  });

  test("refuses a short password and a mismatch without counting an attempt", async () => {
    for (let i = 0; i < 6; i++) {
      expect(await accept({ password: "short" })).toMatchObject({
        errors: { password: "Use at least 12 characters" },
      });
      expect(await accept({ passwordConfirmation: "another password" })).toMatchObject({
        errors: { passwordConfirmation: "Passwords do not match" },
      });
    }
    expect(await accept()).toEqual({ redirect: "/" });
  });

  test("shows the rate-limit message from the sixth submission", async () => {
    for (let i = 0; i < 5; i++) await accept({ token: "unknown" });
    expect(await accept()).toMatchObject({
      errors: { login: "Too many attempts, try again later" },
    });
    expect(store.size).toBe(0);
  });
});
