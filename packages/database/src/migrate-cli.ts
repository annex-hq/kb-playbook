import { getEnv } from "./env.ts";
import { migrate } from "./migrate.ts";

await migrate(getEnv().DATABASE_URL);
console.log("Migrations applied.");
