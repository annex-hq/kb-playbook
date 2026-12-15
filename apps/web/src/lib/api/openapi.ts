import { z } from "zod";
import type { ApiSurface } from "./with-api.ts";
import { errorBody } from "./with-api.ts";

type ResponseSpec = { description: string; schema?: z.ZodType };

/** What a route declares about itself; `routes.ts` lists them all and the specification is built from the list. */
export type RouteSpec = {
  method: "get" | "post" | "put" | "patch" | "delete";
  /** OpenAPI path template, e.g. `/api/manage/entries/{id}`. */
  path: string;
  surface: ApiSurface;
  summary: string;
  /** The query parameters, validated by the same schema the handler parses with. */
  query?: z.ZodObject;
  /** The JSON request body, validated by the same schema the handler parses with. */
  body?: z.ZodType;
  /** Success answers by status. */
  responses: Record<number, ResponseSpec>;
  /** The error statuses specific to this route; 401, 429 and 500 apply to all. */
  errors?: readonly (403 | 404 | 409 | 422)[];
};

const ERROR_RESPONSES: Record<number, string> = {
  401: "No token, an invalid or revoked token, or a deactivated member.",
  403: "The credential does not allow this call.",
  404: "Not found, or not visible to the caller.",
  409: "Conflict with the current state (`slug_taken`, `entry_changed`).",
  422: "Invalid fields, named in `error.fields`.",
  429: "Too many failed attempts; see `Retry-After`.",
  500: "Internal error.",
};

function jsonSchema(schema: z.ZodType, io: "input" | "output" = "output") {
  const { $schema: _dialect, ...rest } = z.toJSONSchema(schema, { target: "draft-2020-12", io });
  return rest;
}

function parameters(query: z.ZodObject) {
  return Object.entries(query.shape).map(([name, field]) => ({
    name,
    in: "query",
    required: !(field as z.ZodType).safeParse(undefined).success,
    schema: jsonSchema(field as z.ZodType, "input"),
  }));
}

function operation(route: RouteSpec) {
  const errors = [401, ...(route.errors ?? []), 429, 500];
  return {
    summary: route.summary,
    tags: [route.surface],
    security: [{ bearer: [] }],
    ...(route.query ? { parameters: parameters(route.query) } : {}),
    ...(route.body
      ? {
          requestBody: {
            required: true,
            content: { "application/json": { schema: jsonSchema(route.body, "input") } },
          },
        }
      : {}),
    responses: {
      ...Object.fromEntries(
        Object.entries(route.responses).map(([status, { description, schema }]) => [
          status,
          {
            description,
            ...(schema ? { content: { "application/json": { schema: jsonSchema(schema) } } } : {}),
          },
        ]),
      ),
      ...Object.fromEntries(
        errors.map((status) => [
          status,
          {
            description: ERROR_RESPONSES[status],
            content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } },
          },
        ]),
      ),
    },
  };
}

/** The OpenAPI 3.1 document of the listed routes. */
export function buildOpenApi(routes: readonly RouteSpec[]) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of routes) {
    paths[route.path] = { ...paths[route.path], [route.method]: operation(route) };
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "Knowledge base API",
      version: "1.0.0",
      description:
        "Two surfaces: `consult` (read-only whatever the token, active entries only) and `manage` (a member's own maintenance). Only a bearer token is accepted; the session cookie is never read.",
    },
    tags: [
      { name: "consult", description: "Read-only." },
      {
        name: "manage",
        description: "A member's own maintenance; writes need a `full_access` token.",
      },
    ],
    security: [{ bearer: [] }],
    paths,
    components: {
      securitySchemes: {
        bearer: {
          type: "http",
          scheme: "bearer",
          description: "A personal API token (`kb_…`) in `Authorization: Bearer <token>`.",
        },
      },
      schemas: { Error: jsonSchema(errorBody) },
    },
  };
}
