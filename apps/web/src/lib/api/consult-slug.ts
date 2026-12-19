import { ValidationError } from "@annex-hq/auth";
import { ENTRY_LIMITS, SLUG_PATTERN } from "@annex-hq/knowledge/rules";

/** A path slug on the consult surface; malformed values throw `ValidationError` with `fields: ["slug"]`. */
export function parseConsultSlug(slug: string): string {
  if (slug.length > ENTRY_LIMITS.slug || !SLUG_PATTERN.test(slug)) {
    throw new ValidationError("Invalid fields: slug", ["slug"]);
  }
  return slug;
}
