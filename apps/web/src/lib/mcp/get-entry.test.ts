import { type MemberPrincipal, requirePrincipal } from "@annex-hq/auth";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "../../app/api/consult/entries/[slug]/route.ts";
import { buildServer } from "./index.ts";

const server = vi.hoisted(() => ({
  knowledge: null as Awaited<ReturnType<typeof createTestKnowledge>>["knowledge"] | null,
}));

vi.mock("@annex-hq/knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@annex-hq/knowledge")>();
  return {
    ...real,
    getEntry: (...args: Parameters<typeof real.getEntry>) => {
      if (!server.knowledge) throw new Error("test knowledge not initialised");
      return server.knowledge.getEntry(...args);
    },
  };
});

vi.mock("@annex-hq/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@annex-hq/auth")>()),
  requirePrincipal: vi.fn(),
}));

const mocked = vi.mocked(requirePrincipal);
const testKnowledge = await createTestKnowledge();
server.knowledge = testKnowledge.knowledge;

const clients: Client[] = [];
afterAll(testKnowledge.close);
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

let ada: MemberPrincipal;

beforeEach(async () => {
  await testKnowledge.reset();
  ada = await testKnowledge.newMember("Ada");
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

describe("get_entry MCP", () => {
  test("returns the same JSON as the API (S11)", async () => {
    await testKnowledge.knowledge.createEntry(ada, {
      title: "Shared",
      summary: "s",
      appliesWhen: "w",
      rule: "r",
      rationale: "ra",
      slug: "shared",
      status: "active",
      private: false,
    });

    const api = await (
      await GET(new Request("http://localhost/api/consult/entries/shared"), {
        params: Promise.resolve({ slug: "shared" }),
      })
    ).json();
    const client = await mcpClient();
    const mcp = await client.callTool({ name: "get_entry", arguments: { slug: "shared" } });
    expect(mcp.isError).not.toBe(true);
    expect(JSON.parse(toolJson(mcp))).toEqual(api);
  });

  test("answers slug validation like the API (S7)", async () => {
    const client = await mcpClient();
    const mcp = await client.callTool({ name: "get_entry", arguments: { slug: "Bad_Slug" } });
    expect(mcp.isError).toBe(true);
    expect(JSON.parse(toolJson(mcp))).toEqual({
      error: {
        code: "validation_failed",
        message: "Invalid fields: slug",
        fields: ["slug"],
      },
    });
  });
});
