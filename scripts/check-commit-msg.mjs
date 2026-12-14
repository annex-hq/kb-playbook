#!/usr/bin/env node
// Conventional Commits rule on the subject line. Usage: node scripts/check-commit-msg.mjs <message-file>
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const TYPES = "feat|fix|chore|docs|refactor|test|build|ci|perf|style|revert";
const SUBJECT = new RegExp(`^(${TYPES})(\\([a-z0-9-]+\\))?!?: \\S.*$`);
const GENERATED = /^(Merge|Revert) /;

export function isValidSubject(message) {
  const subject = message.split("\n", 1)[0];
  return GENERATED.test(subject) || SUBJECT.test(subject);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const message = readFileSync(process.argv[2], "utf8");
  if (!isValidSubject(message)) {
    console.error(
      `Commit message must follow Conventional Commits: <${TYPES}>(scope)?: description (see docs/conventions.md).`,
    );
    process.exit(1);
  }
}
