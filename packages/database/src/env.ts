import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

/** Deployment variables of `packages/database`. The only module of the package allowed to read `process.env`. */
export const server = {
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
};

export function validateEnv(runtimeEnv: Record<string, string | undefined>) {
  return createEnv({
    server,
    runtimeEnv,
    emptyStringAsUndefined: true,
    onValidationError: (issues) => {
      const lines = issues.map(
        (issue) => `${issue.path?.join(".") ?? "(unknown)"}: ${issue.message}`,
      );
      throw new Error(`Invalid environment variables:\n${lines.join("\n")}`);
    },
  });
}

let cached: ReturnType<typeof validateEnv> | undefined;

/** The validated variables, read on first use so that importing the package needs no database (previews and builds touch none). */
export function getEnv() {
  cached ??= validateEnv(process.env);
  return cached;
}
