import { ValidationError } from "@annex-hq/auth";
import type { z } from "zod";

/** The parsed value, or a `ValidationError` naming the invalid fields (dotted paths) for the API's 422. */
export function parseOrThrow<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields = [
    ...new Set(
      result.error.issues.map((issue) => issue.path.join(".")).filter((path) => path !== ""),
    ),
  ];
  const message =
    fields.length > 0
      ? `Invalid fields: ${fields.join(", ")}`
      : (result.error.issues[0]?.message ?? "Invalid request");
  throw new ValidationError(message, fields);
}
