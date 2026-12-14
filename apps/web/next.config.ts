import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@annex-hq/knowledge", "@annex-hq/auth"],
};

export default config;
