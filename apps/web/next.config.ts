import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";
import "./src/env.ts"; // validates the deployment variables when the app or the build starts
import { securityHeaders } from "./src/security-headers.ts";

export default function config(phase: string): NextConfig {
  return {
    agentRules: false, // agent instructions are written by the project, not by `next dev`
    experimental: { agentUpgrade: false },
    // An invitation link carries its token in the path: `next dev` does not log those requests.
    logging: { incomingRequests: { ignore: [/\/invitation\//] } },
    transpilePackages: ["@annex-hq/knowledge", "@annex-hq/auth"],
    headers: async () => [
      {
        source: "/:path*",
        headers: securityHeaders({ development: phase === PHASE_DEVELOPMENT_SERVER }),
      },
    ],
  };
}
