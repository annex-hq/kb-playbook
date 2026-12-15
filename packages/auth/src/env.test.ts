import { expect, test } from "vitest";
import { validateEnv } from "./env.ts";

test("SETUP_SECRET is optional outside production and at least 24 characters when set", () => {
  expect(() => validateEnv({})).not.toThrow();
  expect(() => validateEnv({ SETUP_SECRET: "x".repeat(23) })).toThrow(/SETUP_SECRET/);
  expect(validateEnv({ SETUP_SECRET: "x".repeat(24) }).SETUP_SECRET).toBe("x".repeat(24));
});

test("SETUP_SECRET is required in staging (Preview build of main), not in other previews", () => {
  const staging = { VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "main" };
  expect(() => validateEnv(staging)).toThrow(/SETUP_SECRET/);
  expect(() => validateEnv({ ...staging, SETUP_SECRET: "x".repeat(24) })).not.toThrow();
  expect(() =>
    validateEnv({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "feat/47-x" }),
  ).not.toThrow();
});

test("SETUP_SECRET is required in production, and its value is never printed", () => {
  expect(() => validateEnv({ VERCEL_ENV: "production" })).toThrow(/SETUP_SECRET/);
  expect(() =>
    validateEnv({ VERCEL_ENV: "production", SETUP_SECRET: "x".repeat(24) }),
  ).not.toThrow();
  expect(() => validateEnv({ SETUP_SECRET: "short-secret" })).toThrow(
    expect.objectContaining({ message: expect.stringMatching(/^(?!.*short-secret)/s) }),
  );
});
