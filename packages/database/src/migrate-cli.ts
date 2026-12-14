import { env } from "./env.ts";
import { migrate } from "./migrate.ts";

await migrate(env.DATABASE_URL);
console.log("Migrations applied.");
