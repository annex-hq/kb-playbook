#!/usr/bin/env node
// Test rules: every package with a Vitest `test` script sets `maxWorkers: 2` in its vitest config, and no test file uses `.concurrent`.
// Usage: node scripts/check-tests.mjs [repoRoot]
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

function packages(root) {
  const found = [];
  for (const group of ["apps", "packages"]) {
    for (const entry of readdirSync(join(root, group), { withFileTypes: true })) {
      if (entry.isDirectory()) found.push(join(root, group, entry.name));
    }
  }
  return found;
}

function testFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...testFiles(path));
    else if (/\.test\.tsx?$/.test(entry.name)) files.push(path);
  }
  return files;
}

export function findViolations(root) {
  const violations = [];
  for (const dir of packages(root)) {
    const manifest = join(dir, "package.json");
    if (!existsSync(manifest)) continue;
    const test = JSON.parse(readFileSync(manifest, "utf8")).scripts?.test;
    if (test?.includes("vitest")) {
      const config = join(dir, "vitest.config.ts");
      if (!existsSync(config) || !/maxWorkers:\s*2\b/.test(readFileSync(config, "utf8"))) {
        violations.push(`${config}: missing or does not set maxWorkers: 2`);
      }
    }
    for (const file of testFiles(dir)) {
      if (/\b(it|test|describe)\.concurrent\b|\.concurrent\b/.test(readFileSync(file, "utf8"))) {
        violations.push(`${file}: uses .concurrent`);
      }
    }
  }
  return violations;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), "..", ".."));
  const violations = findViolations(root);
  if (violations.length > 0) {
    console.error(`Test rules broken:\n${violations.join("\n")}`);
    process.exit(1);
  }
  console.log("Test rules hold.");
}
