import type { MemberPrincipal } from "@annex-hq/auth";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, test, vi } from "vitest";

const tokens = new Map<string, MemberPrincipal>([
  [
    "kb_full",
    {
      kind: "member",
      member: { userId: "u1", displayName: "Ada Lovelace", profile: "member" },
      credential: { kind: "token", scope: "full_access" },
    },
  ],
]);
const requirePrincipal = vi.fn();

vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  requirePrincipal,
}));

const { AuthenticationError, RateLimitedError } = await import("@annex-hq/auth");
const { POST } = await import("./route.ts");

// The real `requirePrincipal` (tested in `packages/auth`): the cookie is never read on `mcp`,
// only a valid `Authorization: Bearer` header gives a member.
requirePrincipal.mockImplementation(
  async (input: { surface: string; cookie?: string; authorization?: string }) => {
    expect(input.surface).toBe("mcp");
    expect(input).not.toHaveProperty("cookie");
    const token = input.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    const principal = token ? tokens.get(token) : undefined;
    if (!principal) throw new AuthenticationError();
    return principal;
  },
);

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "test", version: "0.0.0" },
  },
};

function post(surface: string, headers: Record<string, string> = {}, body: unknown = initialize) {
  return POST(
    new Request(`http://localhost:3000/mcp/${surface}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ surface }) },
  );
}

describe("POST /mcp/[surface]", () => {
  test.each(["consult", "manage"])("answers 401 on %s without a token", async (surface) => {
    const response = await post(surface);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
  });

  test.each(["consult", "manage"])("refuses a session cookie alone on %s", async (surface) => {
    const response = await post(surface, { cookie: "session=anything" });
    expect(response.status).toBe(401);
  });

  test("refuses an unknown token", async () => {
    expect((await post("consult", { authorization: "Bearer kb_nope" })).status).toBe(401);
  });

  test("answers 404 on an unknown surface", async () => {
    expect((await post("other", { authorization: "Bearer kb_full" })).status).toBe(404);
  });

  test("answers 429 with Retry-After when failed bearers are rate limited", async () => {
    requirePrincipal.mockRejectedValueOnce(new RateLimitedError(42));
    const response = await post("consult", { authorization: "Bearer kb_nope" });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
  });

  test("an MCP client with a valid token lists and calls whoami", async () => {
    const client = new Client({ name: "test", version: "0.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL("http://localhost:3000/mcp/consult"),
      {
        requestInit: { headers: { authorization: "Bearer kb_full" } },
        fetch: (input, init) =>
          POST(new Request(input, init), { params: Promise.resolve({ surface: "consult" }) }),
      },
    );
    await client.connect(transport);
    expect((await client.listTools()).tools.map((tool) => tool.name)).toContain("whoami");
    const result = await client.callTool({ name: "whoami", arguments: {} });
    expect(result.content).toEqual([
      { type: "text", text: JSON.stringify({ displayName: "Ada Lovelace", scope: "full_access" }) },
    ]);
    await client.close();
  });
});
