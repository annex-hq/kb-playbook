import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { migrationsFolder } from "./migrations.ts";

const journal: { entries: { idx: number; tag: string }[] } = JSON.parse(
  readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8"),
);
const sqlFiles = readdirSync(migrationsFolder)
  .filter((name) => name.endsWith(".sql"))
  .map((name) => name.slice(0, -".sql".length))
  .sort();

test("every SQL file is in the journal and every journal entry has its SQL file", () => {
  expect(journal.entries.map((entry) => entry.tag).sort()).toEqual(sqlFiles);
});

test("journal entries are numbered in order and named after their number", () => {
  journal.entries.forEach((entry, index) => {
    expect(entry.idx).toBe(index);
    expect(entry.tag).toMatch(new RegExp(`^${String(index).padStart(4, "0")}_[a-z0-9_]+$`));
  });
});
