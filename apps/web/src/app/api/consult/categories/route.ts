import { withApi } from "../../../../lib/api/with-api.ts";
import { consultListCategories } from "../../../../lib/consult/list-categories.ts";

export const GET = withApi({
  surface: "consult",
  handler: async () => Response.json(consultListCategories()),
});
