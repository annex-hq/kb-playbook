import { z } from "zod";
import { parseConsultSlug } from "../api/consult-slug.ts";
import { consultGetEntry } from "../consult/get-entry.ts";
import type { ToolDefinition } from "./registry.ts";

const schema = { slug: z.string() };

/** One visible active entry; same JSON as `GET /api/consult/entries/{slug}`. */
export const getEntry: ToolDefinition<typeof schema> = {
  surface: ["consult", "manage"],
  name: "get_entry",
  description: "One visible active entry by slug.",
  scope: "read",
  schema,
  handler: (principal, input) => consultGetEntry(principal, parseConsultSlug(input.slug)),
};
