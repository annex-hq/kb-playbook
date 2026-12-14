import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

/** Deployment variables of `apps/web`. The only module allowed to read `process.env`. */
export const server = {
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  APP_URL: z.url({ protocol: /^https?$/ }),
};

export function validateEnv(runtimeEnv: Record<string, string | undefined>) {
  return createEnv({
    server,
    runtimeEnv,
    // Previews have no database and no variable: their build validates nothing.
    skipValidation: runtimeEnv.VERCEL_ENV === "preview",
    emptyStringAsUndefined: true,
    onValidationError: (issues) => {
      const lines = issues.map(
        (issue) => `${issue.path?.join(".") ?? "(unknown)"}: ${issue.message}`,
      );
      throw new Error(`Invalid environment variables:\n${lines.join("\n")}`);
    },
  });
}

export const env = validateEnv(process.env);
