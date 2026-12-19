import { parseConsultSlug } from "../../../../../lib/api/consult-slug.ts";
import { withApi } from "../../../../../lib/api/with-api.ts";
import { consultGetEntry } from "../../../../../lib/consult/get-entry.ts";

export const GET = withApi({
  surface: "consult",
  handler: async ({ principal, params }) =>
    Response.json(await consultGetEntry(principal, parseConsultSlug(params.slug))),
});
