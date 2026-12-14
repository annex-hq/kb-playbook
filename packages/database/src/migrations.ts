import { fileURLToPath } from "node:url";

/** The numbered SQL files and `meta/_journal.json`: the only description of the schema. */
export const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));
