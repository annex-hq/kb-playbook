import { type MemberPrincipal, requirePrincipal } from "@annex-hq/auth";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "../../app/api/consult/categories/route.ts";
import { buildServer } from "./index.ts";

vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  requirePrincipal: vi.fn(),
}));

const mocked = vi.mocked(requirePrincipal);
const testKnowledge = await createTestKnowledge();

const clients: Client[] = [];
afterAll(testKnowledge.close);
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

let ada: MemberPrincipal;

beforeEach(async () => {
  await testKnowledge.reset();
  ada = await testKnowledge.newMember("Ada");
  mocked.mockReset();
  mocked.mockResolvedValue(ada);
});

function toolJson(result: unknown) {
  const content = (result as { content?: ReadonlyArray<{ type: string; text?: string }> }).content;
  return content?.find((part) => part.type === "text")?.text ?? "";
}

async function mcpClient() {
  const principal: MemberPrincipal = {
    ...ada,
    credential: { kind: "token", scope: "full_access" },
  };
  const mcpServer = buildServer({ surface: "consult", principal });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([mcpServer.connect(serverSide), client.connect(clientSide)]);
  clients.push(client);
  return client;
}

describe("list_categories MCP", () => {
  test("returns the same JSON as the API (S11, S13)", async () => {
    const api = await (await GET(new Request("http://localhost/api/consult/categories"))).json();
    const client = await mcpClient();
    const mcp = await client.callTool({ name: "list_categories", arguments: {} });
    expect(mcp.isError).not.toBe(true);
    expect(JSON.parse(toolJson(mcp))).toEqual(api);
  });
});
