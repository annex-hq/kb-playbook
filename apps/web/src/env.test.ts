import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const valid = {
  DATABASE_URL: "postgres://user:secret@localhost:5432/kb",
  APP_URL: "https://kb.example.com",
};

// env.ts validates the environment when imported: the "test" script of package.json provides a valid one.
const { server, validateEnv } = await import("./env.ts");

const root = new URL("../../../", import.meta.url);
const names = Object.keys(server).sort();

test("valid variables produce a typed object", () => {
  const env = validateEnv(valid);
  expect(env.DATABASE_URL).toBe(valid.DATABASE_URL);
  expect(env.APP_URL).toBe(valid.APP_URL);
});

test("a missing DATABASE_URL throws naming it", () => {
  expect(() => validateEnv({ APP_URL: valid.APP_URL })).toThrow(/DATABASE_URL/);
  expect(() => validateEnv({ ...valid, DATABASE_URL: "" })).toThrow(/DATABASE_URL/);
});

test("an APP_URL that is not a URL throws naming it, and never prints the value", () => {
  expect(() => validateEnv({ ...valid, APP_URL: "not-a-url" })).toThrow(
    expect.objectContaining({
      message: expect.stringMatching(/^(?!.*not-a-url).*APP_URL/s),
    }),
  );
});

test("a DATABASE_URL that is not a Postgres URL throws naming it", () => {
  expect(() => validateEnv({ ...valid, DATABASE_URL: "https://example.com" })).toThrow(
    /DATABASE_URL/,
  );
});

test("SETUP_SECRET is optional outside production and staging, at least 24 characters when set, required in production", () => {
  expect(() => validateEnv(valid)).not.toThrow();
  expect(() => validateEnv({ ...valid, SETUP_SECRET: "x".repeat(23) })).toThrow(/SETUP_SECRET/);
  expect(validateEnv({ ...valid, SETUP_SECRET: "x".repeat(24) }).SETUP_SECRET).toBe("x".repeat(24));
  expect(() => validateEnv({ ...valid, VERCEL_ENV: "production" })).toThrow(/SETUP_SECRET/);
  expect(() =>
    validateEnv({ ...valid, VERCEL_ENV: "production", SETUP_SECRET: "x".repeat(24) }),
  ).not.toThrow();
});

test("staging (the Preview build of main) requires SETUP_SECRET, a pull request preview does not", () => {
  const staging = { ...valid, VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "main" };
  expect(() => validateEnv(staging)).toThrow(/SETUP_SECRET/);
  expect(() => validateEnv({ ...staging, SETUP_SECRET: "x".repeat(24) })).not.toThrow();
  expect(() => validateEnv({ ...valid, VERCEL_ENV: "preview" })).not.toThrow();
  expect(() =>
    validateEnv({ ...valid, VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feat/47-x" }),
  ).not.toThrow();
});

test("every deployed environment validates its variables: a preview without a database fails", () => {
  expect(() => validateEnv({ VERCEL_ENV: "preview" })).toThrow(/DATABASE_URL/);
  expect(() => validateEnv({ VERCEL_ENV: "production" })).toThrow(/DATABASE_URL/);
});

test(".env.example lists exactly the declared variables", () => {
  const listed = readFileSync(new URL(".env.example", root), "utf8")
    .split("\n")
    .flatMap((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1] ?? [])
    .sort();
  expect(listed).toEqual(names);
});

test("turbo.json declares every variable read at build time", () => {
  const turbo = JSON.parse(readFileSync(new URL("turbo.json", root), "utf8"));
  expect([...turbo.tasks.build.env].sort()).toEqual(names);
});
