#!/usr/bin/env node
// Exact versions rule: no ^ or ~ range in any package.json. Usage: node scripts/check-versions.mjs [repoRoot]
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SECTIONS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"];

function manifests(root) {
  const found = [join(root, "package.json")];
  for (const group of ["apps", "packages"]) {
    for (const entry of readdirSync(join(root, group), { withFileTypes: true })) {
      if (entry.isDirectory()) found.push(join(root, group, entry.name, "package.json"));
    }
  }
  return found;
}

export function findRanges(root) {
  const ranges = [];
  for (const file of manifests(root)) {
    const pkg = JSON.parse(readFileSync(file, "utf8"));
    for (const section of SECTIONS) {
      for (const [name, version] of Object.entries(pkg[section] ?? {})) {
        if (/^[\^~]/.test(version)) ranges.push(`${file}: ${name}@${version}`);
      }
    }
  }
  return ranges;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), "..", ".."));
  const ranges = findRanges(root);
  if (ranges.length > 0) {
    console.error(`Dependency ranges found (use exact versions):\n${ranges.join("\n")}`);
    process.exit(1);
  }
  console.log("Dependency versions are exact.");
}
