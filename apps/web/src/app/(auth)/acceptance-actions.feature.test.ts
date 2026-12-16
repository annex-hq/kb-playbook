// The acceptance scenarios of "Accounts and access" at the level of the screen actions.
import { anonymous, SESSION_COOKIE_NAME } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { afterAll, beforeEach, expect, test } from "vitest";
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

const accept = (link = token) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({
    token: link,
    login: "grace",
    displayName: "Grace",
    password: "correct horse battery",
    passwordConfirmation: "correct horse battery",
  })) {
    data.set(name, value);
  }
  return actions.accept(data);
};
const principalOf = (cookie = store.get(SESSION_COOKIE_NAME)) => auth.resolvePrincipal({ cookie });

test("S2: an invitee with a valid link gets an account, is signed in and lands on /", async () => {
  expect(await accept()).toEqual({ redirect: "/" });

  expect(await principalOf()).toMatchObject({
    kind: "member",
    member: { displayName: "Grace", profile: "member" },
    credential: { kind: "session" },
  });
});

test("S6: a signed-in member who accepts gets the new session and loses the previous one", async () => {
  const eve = await newMember("Eve");
  const previous = await auth.createSession(eve, { userId: eve.member.userId });
  store.set(SESSION_COOKIE_NAME, previous.token);

  expect(await accept()).toEqual({ redirect: "/" });

  expect(await principalOf(previous.token)).toEqual(anonymous);
  expect(await principalOf()).toMatchObject({ member: { displayName: "Grace" } });
});

test("S19: from the sixth submission the screen says there were too many attempts", async () => {
  for (let i = 0; i < 5; i++) {
    expect(await accept("unknown")).toMatchObject({ linkInvalid: true });
  }

  expect(await accept()).toMatchObject({
    errors: { login: "Too many attempts, try again later" },
  });
  expect(store.size).toBe(0);
  expect(await auth.invitationIsValid(anonymous, { token })).toBe(true);
});
