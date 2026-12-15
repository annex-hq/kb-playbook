import { Validator } from "@seriousme/openapi-schema-validator";
import { describe, expect, test } from "vitest";
import { z } from "zod";
import { buildOpenApi, type RouteSpec } from "./openapi.ts";
import { paginatedSchema, paginationQuery } from "./pagination.ts";
import { apiRoutes } from "./routes.ts";

async function validate(document: unknown) {
  return new Validator().validate(document as Record<string, unknown>);
}

const entry = z.object({ id: z.string(), title: z.string() });
const sample: RouteSpec[] = [
  {
    method: "get",
    path: "/api/consult/entries",
    surface: "consult",
    summary: "List entries.",
    query: paginationQuery.extend({ q: z.string().optional() }),
    responses: { 200: { description: "A page.", schema: paginatedSchema(entry) } },
  },
  {
    method: "patch",
    path: "/api/manage/entries/{id}",
    surface: "manage",
    summary: "Update an entry.",
    body: z.object({ title: z.string().min(1), version: z.int() }),
    errors: [403, 404, 409, 422],
    responses: { 200: { description: "The entry.", schema: entry } },
  },
];

const document = () =>
  buildOpenApi(sample) as ReturnType<typeof buildOpenApi> & {
    paths: Record<string, Record<string, unknown>>;
  };

describe("buildOpenApi", () => {
  test("the specification of the registered routes is valid OpenAPI 3.1", async () => {
    const document = buildOpenApi(apiRoutes);

    expect(document.openapi).toBe("3.1.0");
    const result = await validate(document);
    expect(result.errors ?? []).toEqual([]);
    expect(result.valid).toBe(true);
  });

  test("a document with query, body, path parameters and errors is valid OpenAPI 3.1", async () => {
    const result = await validate(buildOpenApi(sample));

    expect(result.errors ?? []).toEqual([]);
    expect(result.valid).toBe(true);
  });

  test("the validator rejects a broken document", async () => {
    const result = await validate({ ...buildOpenApi(apiRoutes), paths: "nope" });

    expect(result.valid).toBe(false);
  });

  test("documents the bearer scheme, the error shape and the pagination", () => {
    const document = buildOpenApi(sample);

    expect(document.components.securitySchemes.bearer).toMatchObject({
      type: "http",
      scheme: "bearer",
    });
    expect(document.components.schemas.Error).toMatchObject({
      properties: { error: { required: ["code", "message"] } },
    });
    expect(document.paths["/api/consult/entries"]).toMatchObject({
      get: {
        parameters: [
          { name: "limit", in: "query", required: false },
          { name: "offset", in: "query", required: false },
          { name: "q", in: "query", required: false },
        ],
        responses: {
          200: {
            content: {
              "application/json": { schema: { required: ["items", "total", "limit", "offset"] } },
            },
          },
        },
      },
    });
  });

  test("builds request bodies from the schemas that validate them and lists each route's errors", () => {
    const patch = document().paths["/api/manage/entries/{id}"]?.patch;

    expect(patch).toMatchObject({
      requestBody: {
        required: true,
        content: { "application/json": { schema: { required: ["title", "version"] } } },
      },
    });
    expect(Object.keys((patch as { responses: object }).responses)).toEqual([
      "200",
      "401",
      "403",
      "404",
      "409",
      "422",
      "429",
      "500",
    ]);
  });
});
