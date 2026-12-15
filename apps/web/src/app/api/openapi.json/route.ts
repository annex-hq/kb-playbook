import { buildOpenApi } from "../../../lib/api/openapi.ts";
import { apiRoutes } from "../../../lib/api/routes.ts";
import { withApi } from "../../../lib/api/with-api.ts";

export const GET = withApi({
  surface: "consult",
  handler: () => Response.json(buildOpenApi(apiRoutes)),
});
