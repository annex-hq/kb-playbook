import { z } from "zod";
import type { RouteSpec } from "./openapi.ts";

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
];
