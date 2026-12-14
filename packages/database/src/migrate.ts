import { drizzle } from "drizzle-orm/node-postgres";
import { migrate as runMigrator } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { migrationsFolder } from "./migrations.ts";

/**
 * Applies the migrations not yet recorded in the database, in journal order, and records them.
 * Uses a plain TCP connection (`pg`), which works on Neon and on a local Postgres alike.
 */
export async function migrate(databaseUrl: string): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await runMigrator(drizzle(pool), { migrationsFolder });
  } finally {
    await pool.end();
  }
}
