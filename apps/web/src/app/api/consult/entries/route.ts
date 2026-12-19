import { withApi } from "../../../../lib/api/with-api.ts";
import { consultListEntries } from "../../../../lib/consult/list-entries.ts";

export const GET = withApi({
  surface: "consult",
  handler: async ({ principal, searchParams }) =>
    Response.json(await consultListEntries(principal, searchParams)),
});
