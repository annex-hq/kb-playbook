import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { migrationsFolder } from "../src/migrations.ts";

type Db = PgDatabase<PgQueryResultHKT>;

async function rows<T>(db: Db, query: string): Promise<T[]> {
  const result = (await db.execute(sql.raw(query))) as unknown as { rows: T[] };
  return result.rows;
}

/**
 * Checks a restored database against the repository: the recorded migrations are exactly the
 * repository's files, in order, and every table of the `public` schema is readable.
 * Returns the problems found; an empty list means the restore is sound.
 */
export async function verify(db: Db): Promise<string[]> {
  const problems: string[] = [];

  const expected = readMigrationFiles({ migrationsFolder }).map((migration) => migration.hash);
  let recorded: string[] = [];
  try {
    recorded = (
      await rows<{ hash: string }>(
        db,
        "select hash from drizzle.__drizzle_migrations order by created_at, id",
      )
    ).map((row) => row.hash);
  } catch (error) {
    problems.push(`Migration journal is not readable: ${(error as Error).message}`);
  }
  if (
    problems.length === 0 &&
    (recorded.length !== expected.length || recorded.some((hash, i) => hash !== expected[i]))
  ) {
    problems.push(
      `Migration journal differs from the repository: ${recorded.length} recorded, ${expected.length} expected.`,
    );
  }

  const tables = await rows<{ name: string }>(
    db,
    "select quote_ident(tablename) as name from pg_tables where schemaname = 'public' order by tablename",
  );
  for (const { name } of tables) {
    try {
      await rows(db, `select 1 from public.${name} limit 1`);
    } catch (error) {
      problems.push(`Table ${name} is not readable: ${(error as Error).message}`);
    }
  }
  return problems;
}

if (import.meta.main) {
  const databaseUrl = process.argv.at(-1);
  if (process.argv.length < 3 || !databaseUrl || databaseUrl === "--") {
    console.error("Usage: pnpm --filter database verify-restore -- <DATABASE_URL>");
    process.exit(2);
  }
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const problems = await verify(drizzle(pool));
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      process.exitCode = 1;
    } else {
      console.log("Restore verified: migration journal matches, every table is readable.");
    }
  } finally {
    await pool.end();
  }
}
