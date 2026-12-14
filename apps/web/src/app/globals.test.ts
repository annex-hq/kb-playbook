import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "globals.css"), "utf8");

type Tokens = Record<string, string>;

/** Body of the first block that starts with `opener`, braces balanced. */
function block(opener: string): string {
  const start = css.indexOf(opener);
  if (start === -1) throw new Error(`missing block: ${opener}`);
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(css.indexOf("{", start) + 1, i);
  }
  throw new Error(`unbalanced block: ${opener}`);
}

function colours(body: string): Tokens {
  const out: Tokens = {};
  for (const [, name, value] of body.matchAll(/--color-([a-z-]+):\s*(#[0-9a-fA-F]{6});/g)) {
    out[name as string] = (value as string).toLowerCase();
  }
  return out;
}

const light = colours(block("@theme static {"));
const dark = colours(block(':root[data-theme="dark"]'));
const auto = colours(block(":root:not([data-theme])"));

const spec: Record<string, [light: string, dark: string]> = {
  background: ["#fafaf9", "#0c0a09"],
  surface: ["#ffffff", "#1c1917"],
  text: ["#1c1917", "#fafaf9"],
  "text-muted": ["#57534e", "#a8a29e"],
  border: ["#e7e5e4", "#44403c"],
  "border-strong": ["#78716c", "#78716c"],
  accent: ["#2563eb", "#60a5fa"],
  "accent-button": ["#2563eb", "#2563eb"],
  "on-accent-button": ["#ffffff", "#ffffff"],
  danger: ["#b91c1c", "#f87171"],
  "danger-button": ["#b91c1c", "#b91c1c"],
  success: ["#15803d", "#4ade80"],
  notice: ["#b45309", "#fbbf24"],
  disabled: ["#a8a29e", "#78716c"],
};

describe("tokens", () => {
  it.each(Object.entries(spec))("%s has its light and dark value", (role, [l, d]) => {
    expect(light[role]).toBe(l);
    expect(dark[role]).toBe(d);
  });

  it("applies dark under prefers-color-scheme only when no data-theme is set", () => {
    const media = css.indexOf("@media (prefers-color-scheme: dark)");
    expect(media).toBeGreaterThan(-1);
    expect(css.indexOf(":root:not([data-theme])")).toBeGreaterThan(media);
    expect(auto).toEqual(dark);
  });

  it("defines only the listed colour roles", () => {
    expect(Object.keys(light).sort()).toEqual(Object.keys(spec).sort());
  });

  it("resets the default Tailwind palette and breakpoints", () => {
    expect(css).toContain("--color-*: initial;");
    expect(css).toContain("--breakpoint-*: initial;");
  });

  it("sets the type scale, radii, spacing step and reading width", () => {
    for (const declaration of [
      "--text-sm: 14px;",
      "--text-base: 16px;",
      "--text-xl: 20px;",
      "--text-2xl: 24px;",
      "--text-3xl: 30px;",
      "--font-weight-normal: 400;",
      "--font-weight-semibold: 600;",
      "--spacing: 4px;",
      "--radius-field: 6px;",
      "--radius-card: 10px;",
      "--radius-pill: 999px;",
      "--breakpoint-tablet: 640px;",
      "--breakpoint-desktop: 1024px;",
      "--container-reading: 72ch;",
      "--shadow-overlay: 0 4px 16px rgb(0 0 0 / 0.12);",
    ]) {
      expect(css).toContain(declaration);
    }
  });

  it("reads the shadow variable at use time so dark can replace it", () => {
    expect(css).toMatch(/@utility shadow-overlay \{\s*box-shadow: var\(--shadow-overlay\);/);
    expect(block("@theme static {")).not.toContain("--shadow-overlay");
  });

  it("replaces the dark shadow by a 1 px border", () => {
    expect(block(':root[data-theme="dark"]')).toContain(
      "--shadow-overlay: 0 0 0 1px var(--color-border);",
    );
  });
});

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return (
    0.2126 * (channels[0] as number) +
    0.7152 * (channels[1] as number) +
    0.0722 * (channels[2] as number)
  );
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const pairs: Array<[foreground: string, background: string, minimum: number]> = [
  ["text", "background", 4.5],
  ["text-muted", "surface", 4.5],
  ["accent", "surface", 4.5],
  ["on-accent-button", "accent-button", 4.5],
  ["on-accent-button", "danger-button", 4.5],
  ["danger", "surface", 4.5],
  ["success", "surface", 4.5],
  ["notice", "surface", 4.5],
  ["border-strong", "background", 3],
];

describe("WCAG contrast", () => {
  it("computes known ratios", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#777777", "#ffffff")).toBeLessThan(4.5);
  });

  for (const [themeName, tokens] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    it.each(pairs)(`${themeName}: %s on %s is at least %s`, (fg, bg, minimum) => {
      expect(contrast(tokens[fg] as string, tokens[bg] as string)).toBeGreaterThanOrEqual(minimum);
    });
  }
});
