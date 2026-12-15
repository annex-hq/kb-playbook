import { AuthenticationError, RateLimitedError, requirePrincipal } from "@annex-hq/auth";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { buildServer, isMcpSurface } from "../../../lib/mcp/index.ts";

type Context = { params: Promise<{ surface: string }> };

function clientKey(request: Request) {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || undefined;
}

/** Stateless Streamable HTTP: a server and a transport per request, a bearer token only. */
export async function POST(request: Request, { params }: Context): Promise<Response> {
  const { surface } = await params;
  if (!isMcpSurface(surface)) return new Response(null, { status: 404 });

  let principal: Awaited<ReturnType<typeof requirePrincipal>>;
  try {
    principal = await requirePrincipal({
      surface: "mcp",
      authorization: request.headers.get("authorization") ?? undefined,
      clientKey: clientKey(request),
    });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return Response.json(
        { error: "Authentication required" },
        { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
      );
    }
    if (error instanceof RateLimitedError) {
      return Response.json(
        { error: "Too many failed attempts" },
        { status: 429, headers: { "Retry-After": String(error.retryAfterSeconds) } },
      );
    }
    throw error;
  }

  const server = buildServer({ surface, principal });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}
