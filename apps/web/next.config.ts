import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import "./src/env.ts"; // validates the deployment variables when the app or the build starts
import { securityHeaders } from "./src/security-headers.ts";

export default function config(phase: string): NextConfig {
  return {
    transpilePackages: ["@annex-hq/knowledge", "@annex-hq/auth"],
    headers: async () => [
      {
        source: "/:path*",
        headers: securityHeaders({ development: phase === PHASE_DEVELOPMENT_SERVER }),
      },
    ],
  };
}
