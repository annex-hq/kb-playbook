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

const consultEntryGetItem = consultEntryIndexItem.extend({
  category: z.null(),
  appliesWhen: z.string(),
  notAppliesWhen: z.string().nullable(),
  rule: z.string(),
  rationale: z.string(),
  alternatives: z.string().nullable(),
  body: z.string().nullable(),
  createdAt: z.iso.datetime(),
});

const consultCategoryList = z.object({
  items: z.array(z.never()),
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
  {
    method: "get",
    path: "/api/consult/entries/{slug}",
    surface: "consult",
    summary: "One visible active entry.",
    errors: [404, 422],
    responses: {
      200: {
        description: "The entry fields visible on consult.",
        schema: consultEntryGetItem,
      },
    },
  },
  {
    method: "get",
    path: "/api/consult/categories",
    surface: "consult",
    summary: "Entry categories (empty until increment 2).",
    responses: {
      200: {
        description: "An empty category list for now.",
        schema: consultCategoryList,
      },
    },
  },
];
