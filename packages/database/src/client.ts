import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getEnv } from "./env.ts";

let db: ReturnType<typeof create> | undefined;

function create() {
  const pool = new Pool({ connectionString: getEnv().DATABASE_URL });
  // The server may close an idle connection (a Neon compute that suspends). The pool drops it;
  // without a listener its `error` event would stop the process.
  pool.on("error", (error) => console.warn(`Database connection lost: ${error.message}`));
  return drizzle(pool);
}

/** The application database (`pg`, over TCP: Neon and a local Postgres alike), created on first use and shared afterwards. */
export function getDb() {
  db ??= create();
  return db;
}
