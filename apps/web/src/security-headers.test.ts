import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants.js";
import { expect, test } from "vitest";
import config from "../next.config.ts";
import { securityHeaders } from "./security-headers.ts";

async function configuredHeaders(phase: string) {
  const rules = await config(phase).headers?.();
  expect(rules).toHaveLength(1);
  expect(rules?.[0]?.source).toBe("/:path*");
  return new Map(rules?.[0]?.headers.map(({ key, value }) => [key, value]));
}

test("the Next config sends the security headers on every route", async () => {
  const headers = await configuredHeaders(PHASE_PRODUCTION_BUILD);
  expect(headers.get("Strict-Transport-Security")).toMatch(/^max-age=\d+; includeSubDomains$/);
  expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  expect(headers.get("X-Frame-Options")).toBe("DENY");
  expect(headers.get("Permissions-Policy")).toContain("camera=()");
  expect(headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
});

test("the Content-Security-Policy allows only the app's own origin", () => {
  const csp = securityHeaders({ development: false }).find(
    (header) => header.key === "Content-Security-Policy",
  )?.value;
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).not.toContain("'unsafe-eval'");
  expect(csp).not.toMatch(/https?:|\*/);
});

test("'unsafe-eval' is allowed in development only", async () => {
  const development = await configuredHeaders(PHASE_DEVELOPMENT_SERVER);
  expect(development.get("Content-Security-Policy")).toContain("'unsafe-eval'");
});

test("the development server does not log the requests that carry an invitation token", () => {
  const { logging } = config(PHASE_DEVELOPMENT_SERVER);
  const ignored = logging ? logging.incomingRequests : undefined;
  const patterns = typeof ignored === "object" ? (ignored.ignore ?? []) : [];
  expect(patterns.some((pattern) => pattern.test("/invitation/secret-token"))).toBe(true);
  expect(patterns.some((pattern) => pattern.test("/sign-in"))).toBe(false);
});
