import { defineConfig } from "vitest/config";

export default defineConfig({
  // Starting the PGlite socket server of migrate.test.ts is slow while other packages run in parallel.
  test: { maxWorkers: 2, hookTimeout: 30_000 },
});
