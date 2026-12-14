import { readFileSync } from "node:fs";
import { join } from "node:path";
import { migrationsFolder } from "./migrations.ts";

/** Number of migrations in the journal; tests compare what a database recorded with it. */
export const journalLength: number = JSON.parse(
  readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8"),
).entries.length;
