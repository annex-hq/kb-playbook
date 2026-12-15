import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { apiRoutes } from "./routes.ts";

const apiDir = fileURLToPath(new URL("../../app/api", import.meta.url));

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(path);
    return entry.name === "route.ts" ? [path] : [];
  });
}

const METHOD_EXPORT = /export const (GET|POST|PUT|PATCH|DELETE)\b/g;

describe("API route files", () => {
  const files = routeFiles(apiDir);

  test("there is at least the specification route", () => {
    expect(files.length).toBeGreaterThan(0);
  });

  test.each(files.map((file) => [relative(apiDir, file), file]))(
    "%s wraps every method in withApi and is declared in routes.ts",
    (_name, file) => {
      const source = readFileSync(file as string, "utf8");
      const path = `/api/${relative(apiDir, join(file as string, ".."))
        .split(sep)
        .join("/")}`.replace(/\[(\w+)\]/g, "{$1}");
      const methods = [...source.matchAll(METHOD_EXPORT)].map((m) => m[1] as string);

      expect(methods.length).toBeGreaterThan(0);
      for (const method of methods) {
        expect(source).toMatch(new RegExp(`export const ${method} = withApi\\(`));
        expect(apiRoutes.some((r) => r.path === path && r.method === method.toLowerCase())).toBe(
          true,
        );
      }
    },
  );
});
