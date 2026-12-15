import { expect, test, vi } from "vitest";
import { validateEnv } from "./env.ts";

test("a Postgres URL is accepted", () => {
  const url = "postgres://user:secret@localhost:5432/kb";
  expect(validateEnv({ DATABASE_URL: url }).DATABASE_URL).toBe(url);
});

test("a missing or non-Postgres DATABASE_URL throws naming it, never its value", () => {
  expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  expect(() => validateEnv({ DATABASE_URL: "https://secret.example.com" })).toThrow(
    expect.objectContaining({ message: expect.not.stringContaining("secret.example.com") }),
  );
});

test("importing the package reads nothing; getDb alone validates the environment", async () => {
  vi.stubEnv("DATABASE_URL", "");
  const { getDb } = await import("./index.ts");
  expect(() => getDb()).toThrow(/DATABASE_URL/);
  vi.unstubAllEnvs();
});
