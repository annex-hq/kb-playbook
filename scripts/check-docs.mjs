#!/usr/bin/env node
// Index rule: every docs/*.md file is linked from docs/README.md. Usage: node scripts/check-docs.mjs [repoRoot]
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const INDEX = "README.md";

export function findMissing(root) {
  const dir = join(root, "docs");
  const index = readFileSync(join(dir, INDEX), "utf8");
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md") && name !== INDEX)
    .filter((name) => !index.includes(`(${name})`));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), "..", ".."));
  const missing = findMissing(root);
  if (missing.length > 0) {
    console.error(`Missing from docs/${INDEX}:\n${missing.join("\n")}`);
    process.exit(1);
  }
  console.log("Docs index complete.");
}
