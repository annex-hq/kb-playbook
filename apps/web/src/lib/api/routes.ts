import { z } from "zod";
import { consultListQuery } from "./consult-list-params.ts";
import type { RouteSpec } from "./openapi.ts";
import { paginatedSchema } from "./pagination.ts";

const consultEntryIndexItem = z.object({
  slug: z.string(),
  title: z.string(),
  summary: z.string(),
  tags: z.array(z.string()),
  status: z.literal("active"),
  private: z.boolean(),
  updatedAt: z.iso.datetime(),
  verifiedAt: z.iso.datetime(),
});

/** Every API route, in the specification. A new route is declared here, beside its `route.ts`. */
export const apiRoutes: readonly RouteSpec[] = [
  {
    method: "get",
    path: "/api/openapi.json",
    surface: "consult",
    summary: "The OpenAPI 3.1 specification of this API.",
    responses: {
      200: {
        description: "The specification.",
        schema: z.record(z.string(), z.unknown()),
      },
    },
  },
  {
    method: "get",
    path: "/api/consult/entries",
    surface: "consult",
    summary: "Index of visible active entries.",
    query: consultListQuery,
    errors: [422],
    responses: {
      200: {
        description: "A page of index items.",
        schema: paginatedSchema(consultEntryIndexItem),
      },
    },
  },
];
