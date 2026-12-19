import { LIST_ORDERS, LIST_SORTS } from "@annex-hq/knowledge/rules";
import { z } from "zod";
import { consultListEntries } from "../consult/list-entries.ts";
import type { ToolDefinition } from "./registry.ts";

const inputToSearchParams = (input: {
  q?: string | undefined;
  tag?: string | undefined;
  notVerified?: boolean | string | undefined;
  sort?: (typeof LIST_SORTS)[number] | undefined;
  order?: (typeof LIST_ORDERS)[number] | undefined;
  limit?: number | undefined;
  offset?: number | undefined;
}) => {
  const params = new URLSearchParams();
  if (input.q !== undefined) params.set("q", input.q);
  if (input.tag !== undefined) params.set("tag", input.tag);
  if (input.notVerified === true || input.notVerified === "1" || input.notVerified === "true") {
    params.set("notVerified", "1");
  }
  if (input.sort !== undefined) params.set("sort", input.sort);
  if (input.order !== undefined) params.set("order", input.order);
  if (input.limit !== undefined) params.set("limit", String(input.limit));
  if (input.offset !== undefined) params.set("offset", String(input.offset));
  return params;
};

/** The visible active entry index; same JSON as `GET /api/consult/entries`. */
export const listEntries: ToolDefinition = {
  surface: ["consult", "manage"],
  name: "list_entries",
  description: "Visible active entries the token may see, with search and pagination.",
  scope: "read",
  schema: {
    q: z.string().optional(),
    tag: z.string().optional(),
    notVerified: z
      .union([z.literal("1"), z.literal("true"), z.boolean()])
      .optional()
      .describe("When set, only entries not verified for more than 180 days."),
    sort: z.enum(LIST_SORTS).optional(),
    order: z.enum(LIST_ORDERS).optional(),
    limit: z.number().int().min(1).optional(),
    offset: z.number().int().min(0).optional(),
  },
  handler: (principal, input) => consultListEntries(principal, inputToSearchParams(input)),
};
