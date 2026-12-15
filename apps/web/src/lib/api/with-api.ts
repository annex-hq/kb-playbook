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
import { z } from "zod";

/** `consult` is read-only whatever the token and shows active entries only; `manage` is a member's own maintenance surface. */
export type ApiSurface = "consult" | "manage";

/** The body of every error answer. */
export const errorBody = z.object({
  error: z.object({
    code: z.string().meta({ description: "Stable, machine-readable." }),
    message: z.string(),
    fields: z.array(z.string()).optional().meta({ description: "Invalid fields, on 422." }),
  }),
});

export type ApiContext<Params> = {
  request: Request;
  /** The authenticated member; an API call is never anonymous. */
  principal: MemberPrincipal;
  surface: ApiSurface;
  params: Params;
  searchParams: URLSearchParams;
};

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function errorResponse(
  status: number,
  code: string,
  message: string,
  extra: { fields?: readonly string[]; headers?: Record<string, string> } = {},
) {
  const error = { code, message, ...(extra.fields?.length ? { fields: extra.fields } : {}) };
  return Response.json({ error }, { status, headers: extra.headers });
}

/** The JSON answer of a typed error; anything else is a 500 that tells nothing about the cause. */
export function toErrorResponse(error: unknown): Response {
  if (error instanceof AuthenticationError) {
    return errorResponse(401, "unauthenticated", error.message, {
      headers: { "WWW-Authenticate": "Bearer" },
    });
  }
  if (error instanceof RateLimitedError) {
    return errorResponse(429, "rate_limited", error.message, {
      headers: { "Retry-After": String(error.retryAfterSeconds) },
    });
  }
  if (error instanceof ForbiddenError) return errorResponse(403, "forbidden", error.message);
  if (error instanceof NotFoundError) return errorResponse(404, "not_found", error.message);
  if (error instanceof ValidationError) {
    return errorResponse(422, "validation_failed", error.message, { fields: error.fields });
  }
  if (error instanceof ConflictError) return errorResponse(409, error.code, error.message);
  console.error(error);
  return errorResponse(500, "internal_error", "Internal error");
}

function clientKey(request: Request): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || undefined;
}

function assertMayCall(surface: ApiSurface, method: string, principal: MemberPrincipal) {
  if (SAFE_METHODS.has(method)) return;
  if (surface === "consult") throw new ForbiddenError("This surface is read-only");
  if (principal.credential.kind === "token" && principal.credential.scope === "read_only") {
    throw new ForbiddenError("This token is read-only");
  }
}

/**
 * Wraps the handler of an API route: the principal comes from the `Authorization: Bearer` header
 * only (the cookie is never read), a write needs a `full_access` token on `manage`, and thrown typed
 * errors become the JSON error body. The handler returns the success `Response`.
 */
export function withApi<Params = Record<string, string>>({
  surface,
  handler,
}: {
  surface: ApiSurface;
  handler: (context: ApiContext<Params>) => Response | Promise<Response>;
}) {
  return async (request: Request, context?: { params: Promise<Params> }): Promise<Response> => {
    try {
      const principal = await requirePrincipal({
        surface: "api",
        authorization: request.headers.get("authorization") ?? undefined,
        clientKey: clientKey(request),
      });
      assertMayCall(surface, request.method, principal);
      return await handler({
        request,
        principal,
        surface,
        params: (await context?.params) as Params,
        searchParams: new URL(request.url).searchParams,
      });
    } catch (error) {
      return toErrorResponse(error);
    }
  };
}
