import { Pool } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import { env } from "./env.ts";

let db: ReturnType<typeof create> | undefined;

function create() {
  return drizzle(new Pool({ connectionString: env.DATABASE_URL }));
}

/** The application database (Neon serverless driver), created on first use and shared afterwards. */
export function getDb() {
  db ??= create();
  return db;
}
