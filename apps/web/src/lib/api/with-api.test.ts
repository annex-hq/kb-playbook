import {
  AuthenticationError,
  ForbiddenError,
  type MemberPrincipal,
  NotFoundError,
  RateLimitedError,
  requirePrincipal,
  ValidationError,
} from "@annex-hq/auth";
import { ConflictError } from "@annex-hq/knowledge";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";
import { parseOrThrow } from "./validation.ts";
import { type ApiSurface, toErrorResponse, withApi } from "./with-api.ts";

vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  requirePrincipal: vi.fn(),
}));

const mocked = vi.mocked(requirePrincipal);

function member(scope: "full_access" | "read_only" = "full_access"): MemberPrincipal {
  return {
    kind: "member",
    member: { userId: "u1", displayName: "Ada", profile: "member" },
    credential: { kind: "token", scope },
  };
}

function call(
  surface: ApiSurface,
  handler: () => Response | Promise<Response>,
  init: RequestInit = {},
) {
  return withApi({ surface, handler })(new Request("http://localhost/api/x", init));
}

async function body(response: Response) {
  return response.json();
}

beforeEach(() => {
  mocked.mockReset();
  mocked.mockResolvedValue(member());
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("withApi", () => {
  test("hands the handler the principal, the surface, the params and the query", async () => {
    const seen = vi.fn();
    const route = withApi<{ id: string }>({
      surface: "manage",
      handler: (context) => {
        seen(context.principal, context.surface, context.params, context.searchParams.get("q"));
        return Response.json({ ok: true }, { status: 201 });
      },
    });

    const response = await route(new Request("http://localhost/api/x?q=1"), {
      params: Promise.resolve({ id: "e1" }),
    });

    expect(response.status).toBe(201);
    expect(seen).toHaveBeenCalledWith(member(), "manage", { id: "e1" }, "1");
  });

  test("resolves the principal from the bearer header only, never the cookie", async () => {
    await call("consult", () => Response.json({}), {
      headers: {
        authorization: "Bearer kb_x",
        cookie: "session=abc",
        "x-forwarded-for": "1.2.3.4, 5.6.7.8",
      },
    });

    expect(mocked).toHaveBeenCalledWith({
      surface: "api",
      authorization: "Bearer kb_x",
      clientKey: "1.2.3.4",
    });
  });

  test("answers an authentication error with 401 and the Bearer challenge, without running the handler", async () => {
    mocked.mockRejectedValue(new AuthenticationError());
    const handler = vi.fn();

    const response = await call("consult", handler);

    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(await body(response)).toEqual({
      error: { code: "unauthenticated", message: "Authentication required" },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  test("refuses a write with a read_only token with 403, without running the handler", async () => {
    mocked.mockResolvedValue(member("read_only"));
    const handler = vi.fn();

    const response = await call("manage", handler, { method: "POST" });

    expect(response.status).toBe(403);
    expect(await body(response)).toEqual({
      error: { code: "forbidden", message: "This token is read-only" },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  test("lets a read_only token read and a full_access token write on manage", async () => {
    mocked.mockResolvedValue(member("read_only"));
    expect((await call("manage", () => Response.json({}))).status).toBe(200);

    mocked.mockResolvedValue(member("full_access"));
    expect((await call("manage", () => Response.json({}), { method: "PATCH" })).status).toBe(200);
  });

  test("refuses any write on the consult surface, whatever the token", async () => {
    const response = await call("consult", () => Response.json({}), { method: "DELETE" });

    expect(response.status).toBe(403);
    expect((await body(response)).error.message).toBe("This surface is read-only");
  });
});

describe("toErrorResponse", () => {
  test.each([
    [
      "forbidden",
      new ForbiddenError("Only the original author can make this entry private"),
      403,
      "forbidden",
      "Only the original author can make this entry private",
    ],
    ["not found", new NotFoundError(), 404, "not_found", "Not found"],
    [
      "slug taken",
      new ConflictError("slug_taken", "Slug is already taken"),
      409,
      "slug_taken",
      "Slug is already taken",
    ],
    [
      "entry changed",
      new ConflictError("entry_changed", "Entry changed since it was read"),
      409,
      "entry_changed",
      "Entry changed since it was read",
    ],
  ])("%s", async (_name, error, status, code, message) => {
    const response = toErrorResponse(error);

    expect(response.status).toBe(status);
    expect(await body(response)).toEqual({ error: { code, message } });
  });

  test("a validation error is a 422 naming the invalid fields", async () => {
    const response = toErrorResponse(
      new ValidationError("Invalid fields: title, slug", ["title", "slug"]),
    );

    expect(response.status).toBe(422);
    expect(await body(response)).toEqual({
      error: {
        code: "validation_failed",
        message: "Invalid fields: title, slug",
        fields: ["title", "slug"],
      },
    });
  });

  test("a rate limited error is a 429 with Retry-After", async () => {
    const response = toErrorResponse(new RateLimitedError(42));

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    expect((await body(response)).error.code).toBe("rate_limited");
  });

  test("an unknown error is a 500 that does not leak its message", async () => {
    const response = toErrorResponse(new Error("connection string postgres://secret"));

    expect(response.status).toBe(500);
    expect(await body(response)).toEqual({
      error: { code: "internal_error", message: "Internal error" },
    });
  });
});

describe("parseOrThrow", () => {
  const schema = z.object({ title: z.string().min(1), nested: z.object({ n: z.number() }) });

  test("returns the parsed value", () => {
    expect(parseOrThrow(schema, { title: "a", nested: { n: 1 } })).toEqual({
      title: "a",
      nested: { n: 1 },
    });
  });

  test("throws a ValidationError naming each invalid field once", () => {
    expect.assertions(2);
    try {
      parseOrThrow(schema, { title: "", nested: { n: "x" } });
    } catch (error) {
      expect(error).toBeInstanceOf(ValidationError);
      expect((error as ValidationError).fields).toEqual(["title", "nested.n"]);
    }
  });
});
