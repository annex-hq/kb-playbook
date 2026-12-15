import { defineConfig } from "vitest/config";

export default defineConfig({
  // Starting a PGlite instance (socket server of migrate.test.ts, second database of
  // verify-restore.test.ts) is slow while other packages run in parallel.
  test: { maxWorkers: 2, hookTimeout: 30_000, testTimeout: 30_000 },
});
