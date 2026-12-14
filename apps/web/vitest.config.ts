import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { maxWorkers: 2, setupFiles: ["./vitest.setup.ts"] },
});
