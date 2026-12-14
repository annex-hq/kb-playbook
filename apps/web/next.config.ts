import type { NextConfig } from "next";
import "./src/env.ts"; // validates the deployment variables when the app or the build starts

const config: NextConfig = {
  transpilePackages: ["@annex-hq/knowledge", "@annex-hq/auth"],
};

export default config;
