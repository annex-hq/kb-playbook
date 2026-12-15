import { anonymous, SESSION_COOKIE_NAME } from "@annex-hq/auth";
import { createTestAuth } from "@annex-hq/auth/testing";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { guardRedirect } from "../../lib/guard";
import { messages } from "../../messages/en";
import { type CookieJar, createAuthActions } from "./auth-actions";

const SECRET = "s3cret-".repeat(4);
const { auth, reset, close } = await createTestAuth({ setupSecret: SECRET });
afterAll(close);

/** A cookie store that keeps what the actions set, like a browser would send it back. */
function fakeJar() {
  const store = new Map<string, string>();
  const jar: CookieJar = {
    get: (name) => (store.has(name) ? { value: store.get(name) as string } : undefined),
    set: (cookie) => store.set(cookie.name, cookie.value),
    delete: (name) => store.delete(name),
  };
  return { jar, store };
}

let browser = fakeJar();
let secure = false;
const actions = () => createAuthActions({ auth, cookies: async () => browser.jar, secure });
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

beforeEach(async () => {
  await reset();
  browser = fakeJar();
  secure = false;
});

const setupFields = {
  setupSecret: SECRET,
  login: "ada",
  displayName: "Ada",
  password: "correct horse battery",
  passwordConfirmation: "correct horse battery",
};
const signInFields = { login: "ada", password: "correct horse battery" };

const principalOf = () => auth.resolvePrincipal({ cookie: browser.store.get(SESSION_COOKIE_NAME) });

describe("setup", () => {
  test("with the right secret creates the admin, signs them in and goes home", async () => {
    expect(await actions().setup(form(setupFields))).toEqual({ redirect: "/" });
    expect(await auth.setupIsOpen(anonymous)).toBe(false);
    expect(await principalOf()).toMatchObject({
      kind: "member",
      member: { displayName: "Ada", profile: "admin" },
    });
  });

  test("with a wrong secret shows the error under the secret and creates nothing", async () => {
    const outcome = await actions().setup(form({ ...setupFields, setupSecret: "wrong" }));
    expect(outcome).toEqual({
      errors: { setupSecret: messages.setupSecretIncorrect },
      values: { login: "ada", displayName: "Ada" },
    });
    expect(await auth.setupIsOpen(anonymous)).toBe(true);
    expect(browser.store.size).toBe(0);
  });

  test("shows the rate-limit message after repeated failures", async () => {
    for (let i = 0; i < 5; i++) {
      await actions().setup(form({ ...setupFields, setupSecret: "wrong" }));
    }
    const outcome = await actions().setup(form(setupFields));
    expect(outcome).toMatchObject({
      errors: { setupSecret: "Too many attempts, try again later" },
    });
    expect(await auth.setupIsOpen(anonymous)).toBe(true);
  });

  test("answers not found once an account exists", async () => {
    await actions().setup(form(setupFields));
    expect(
      await actions().setup(form({ ...setupFields, login: "bob", displayName: "Bob" })),
    ).toEqual({
      notFound: true,
    });
  });

  test("reports a short password and a mismatching confirmation without calling the service", async () => {
    expect(await actions().setup(form({ ...setupFields, password: "short" }))).toMatchObject({
      errors: { password: "Use at least 12 characters" },
    });
    expect(
      await actions().setup(form({ ...setupFields, passwordConfirmation: "another password" })),
    ).toMatchObject({ errors: { passwordConfirmation: "Passwords do not match" } });
    expect(await auth.setupIsOpen(anonymous)).toBe(true);
  });

  test("reports a login format error under the login field and keeps what was typed", async () => {
    const outcome = await actions().setup(form({ ...setupFields, login: "Ada Lovelace" }));
    expect(outcome).toMatchObject({
      errors: { login: expect.stringContaining("Login must be") },
      values: { login: "Ada Lovelace", displayName: "Ada" },
    });
    expect(JSON.stringify(outcome)).not.toContain(setupFields.password);
    expect(await auth.setupIsOpen(anonymous)).toBe(true);
  });

  test("sets a secure cookie only on an HTTPS deployment", async () => {
    secure = true;
    const set: Array<{ secure: boolean; httpOnly: boolean }> = [];
    const spy: CookieJar = { ...browser.jar, set: (cookie) => set.push(cookie) };
    await createAuthActions({ auth, cookies: async () => spy, secure }).setup(form(setupFields));
    expect(set).toEqual([expect.objectContaining({ secure: true, httpOnly: true })]);
  });
});

describe("sign in", () => {
  beforeEach(async () => {
    await actions().setup(form(setupFields));
    browser = fakeJar();
  });

  test("with the right credentials opens a session and goes to the return address", async () => {
    expect(await actions().signIn(form({ ...signInFields, next: "/entries" }))).toEqual({
      redirect: "/entries",
    });
    expect(await principalOf()).toMatchObject({ kind: "member" });
  });

  test("without a return address goes home", async () => {
    expect(await actions().signIn(form(signInFields))).toEqual({ redirect: "/" });
  });

  test.each(["https://evil.test", "//evil.test", "/\\evil.test"])(
    "ignores the return address %s and lands on the home page",
    async (next) => {
      expect(await actions().signIn(form({ ...signInFields, next }))).toEqual({ redirect: "/" });
    },
  );

  test("a wrong login and a wrong password show the identical message and open nothing", async () => {
    const wrongLogin = await actions().signIn(
      form({ login: "nobody", password: signInFields.password }),
    );
    const wrongPassword = await actions().signIn(
      form({ login: "ada", password: "wrong password!" }),
    );
    expect(wrongLogin).toMatchObject({ errors: { password: messages.invalidCredentials } });
    expect(wrongPassword).toMatchObject({ errors: { password: messages.invalidCredentials } });
    expect((wrongLogin as { errors: object }).errors).toEqual(
      (wrongPassword as { errors: object }).errors,
    );
    expect(browser.store.size).toBe(0);
  });

  test("shows the rate-limit message after repeated failures", async () => {
    for (let i = 0; i < 5; i++) {
      await actions().signIn(form({ login: "ada", password: "wrong password!" }));
    }
    expect(await actions().signIn(form(signInFields))).toMatchObject({
      errors: { login: "Too many attempts, try again later" },
    });
    expect(browser.store.size).toBe(0);
  });

  test("asks for the missing fields", async () => {
    expect(await actions().signIn(form({ login: " ", password: "" }))).toMatchObject({
      errors: { login: messages.loginRequired, password: messages.passwordRequired },
    });
  });
});

describe("sign out", () => {
  test("ends the session: the previous cookie no longer opens a page", async () => {
    await actions().setup(form(setupFields));
    const cookie = browser.store.get(SESSION_COOKIE_NAME);
    expect(guardRedirect(await principalOf(), { pathname: "/", search: "" })).toBeNull();

    expect(await actions().signOut()).toEqual({ redirect: "/sign-in" });

    expect(browser.store.has(SESSION_COOKIE_NAME)).toBe(false);
    const replayed = await auth.resolvePrincipal({ cookie });
    expect(replayed).toEqual(anonymous);
    expect(guardRedirect(replayed, { pathname: "/", search: "" })).toBe("/sign-in?next=%2F");
  });

  test("without a session just goes to sign-in", async () => {
    expect(await actions().signOut()).toEqual({ redirect: "/sign-in" });
  });
});
