#!/usr/bin/env node
// Configuration rule: `process.env` is read only in env.ts files. Usage: node scripts/check-process-env.mjs [repoRoot]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKIPPED_DIRS = new Set(["node_modules", ".next", ".turbo", "dist"]);
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const PROCESS_ENV = /\bprocess\s*\.\s*env\b|\bprocess\s*\[\s*["']env["']\s*\]/;

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

export function findViolations(root) {
  const violations = [];
  for (const top of ["apps", "packages"]) {
    for (const file of walk(join(root, top))) {
      if (SOURCE.test(file) && basename(file) !== "env.ts" && PROCESS_ENV.test(readFileSync(file, "utf8"))) {
        violations.push(`${file}: reads process.env`);
      }
    }
  }
  return violations;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), "..", ".."));
  const violations = findViolations(root);
  if (violations.length > 0) {
    console.error(`process.env is read only in env.ts:\n${violations.join("\n")}`);
    process.exit(1);
  }
  console.log("process.env confined to env.ts.");
}
