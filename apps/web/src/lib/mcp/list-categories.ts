import { consultListCategories } from "../consult/list-categories.ts";
import type { ToolDefinition } from "./registry.ts";

/** Empty category list until increment 2; same JSON as `GET /api/consult/categories`. */
export const listCategories: ToolDefinition = {
  surface: ["consult", "manage"],
  name: "list_categories",
  description: "Categories of entries (empty until a later increment).",
  scope: "read",
  schema: {},
  handler: () => consultListCategories(),
};
