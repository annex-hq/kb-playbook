// Runs `next` with the `.env.local` of the repository root: Next only reads the env files of
// `apps/web`. A variable already set wins; without the file (Vercel, CI) nothing is loaded.
// Not `node --env-file`: `next dev` copies the Node options into NODE_OPTIONS, which refuses it.
import { existsSync } from "node:fs";

const file = new URL("../../../.env.local", import.meta.url);
if (existsSync(file)) process.loadEnvFile(file);
await import("next/dist/bin/next");
