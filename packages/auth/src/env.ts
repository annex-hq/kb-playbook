import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

/** Deployment variables of `packages/auth`. The only module of the package allowed to read `process.env`. */
export const server = {
  SETUP_SECRET: z.string().min(24).optional(),
};

/** Staging is the Vercel Preview environment built from `main`; the other previews are pull requests. */
function requiresSetupSecret(runtimeEnv: Record<string, string | undefined>) {
  return (
    runtimeEnv.VERCEL_ENV === "production" ||
    (runtimeEnv.VERCEL_ENV === "preview" && runtimeEnv.VERCEL_GIT_COMMIT_REF === "main")
  );
}

export function validateEnv(runtimeEnv: Record<string, string | undefined>) {
  return createEnv({
    server,
    runtimeEnv,
    emptyStringAsUndefined: true,
    // The first account is created with this secret: production and staging (the Preview build of `main`) cannot go without it.
    createFinalSchema: (shape) =>
      z.object(shape).superRefine((value, ctx) => {
        if (requiresSetupSecret(runtimeEnv) && value.SETUP_SECRET === undefined) {
          ctx.addIssue({
            code: "custom",
            path: ["SETUP_SECRET"],
            message: "Required in production and staging",
          });
        }
      }),
    onValidationError: (issues) => {
      const lines = issues.map(
        (issue) => `${issue.path?.join(".") ?? "(unknown)"}: ${issue.message}`,
      );
      throw new Error(`Invalid environment variables:\n${lines.join("\n")}`);
    },
  });
}

export const env = validateEnv(process.env);
