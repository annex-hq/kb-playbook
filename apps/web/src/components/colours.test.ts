import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findColourViolations } from "./colours";

const dir = import.meta.dirname;
const sources = readdirSync(dir).filter(
  (name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== "colours.ts",
);

describe("role tokens only", () => {
  it("finds the components to check", () => {
    expect(sources).toEqual(
      expect.arrayContaining(["Button.tsx", "Field.tsx", "Banner.tsx", "Toast.tsx", "Dialog.tsx"]),
    );
  });

  it.each(sources)("%s has no colour literal and no dark: variant", (name) => {
    expect(findColourViolations(readFileSync(join(dir, name), "utf8"))).toEqual([]);
  });

  it.each([
    ['className="text-[#fff]"', "hex colour"],
    ['style={{ color: "rgb(0 0 0)" }}', "colour function"],
    ['className="bg-blue-600"', "Tailwind palette or white/black utility"],
    ['className="hover:text-white"', "Tailwind palette or white/black utility"],
    ['className="bg-surface dark:bg-black"', "dark: variant"],
  ])("detects %s", (source, rule) => {
    expect(findColourViolations(source)).toContain(rule);
  });

  it.each([
    'className="bg-accent-button text-on-accent-button border-border-strong"',
    'className="text-text-muted bg-surface/70 outline-accent"',
    'className="shadow-overlay text-danger"',
  ])("accepts role tokens: %s", (source) => {
    expect(findColourViolations(source)).toEqual([]);
  });
});
