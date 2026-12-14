#!/usr/bin/env node
// Layer rule: apps/web never imports @annex-hq/database. Usage: node scripts/check-boundaries.mjs [repoRoot]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const FORBIDDEN = "@annex-hq/database";
const SKIPPED_DIRS = new Set(["node_modules", ".next", ".turbo", "dist"]);
const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const IMPORT = new RegExp(
  String.raw`(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']${FORBIDDEN}(?:/[^"']*)?["']`,
);

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIPPED_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

export function findViolations(root) {
  const webDir = join(root, "apps", "web");
  const violations = [];
  for (const file of walk(webDir)) {
    if (SOURCE.test(file) && IMPORT.test(readFileSync(file, "utf8"))) {
      violations.push(`${file}: imports ${FORBIDDEN}`);
    } else if (file === join(webDir, "package.json")) {
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      const deps = { ...pkg.dependencies, ...pkg.devDependencies };
      if (FORBIDDEN in deps) violations.push(`${file}: depends on ${FORBIDDEN}`);
    }
  }
  return violations;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), "..", ".."));
  const violations = findViolations(root);
  if (violations.length > 0) {
    console.error(`Layer rule broken:\n${violations.join("\n")}`);
    process.exit(1);
  }
  console.log("Layer rules respected.");
}
