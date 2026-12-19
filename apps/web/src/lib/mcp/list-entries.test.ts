import { type MemberPrincipal, requirePrincipal } from "@annex-hq/auth";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET } from "../../app/api/consult/entries/route.ts";
import { buildServer } from "./index.ts";

const server = vi.hoisted(() => ({
  knowledge: null as Awaited<ReturnType<typeof createTestKnowledge>>["knowledge"] | null,
}));

vi.mock("@annex-hq/knowledge", async (importOriginal) => {
  const real = await importOriginal<typeof import("@annex-hq/knowledge")>();
  return {
    ...real,
    listEntries: (...args: Parameters<typeof real.listEntries>) => {
      if (!server.knowledge) throw new Error("test knowledge not initialised");
      return server.knowledge.listEntries(...args);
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
  const server = buildServer({ surface: "consult", principal });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  clients.push(client);
  return client;
}

describe("list_entries MCP", () => {
  test("returns the same JSON as the API for the same data (S11)", async () => {
    for (const slug of ["alpha", "beta"]) {
      await testKnowledge.knowledge.createEntry(ada, {
        title: slug,
        summary: "s",
        appliesWhen: "w",
        rule: "r",
        rationale: "ra",
        slug,
        status: "active",
        private: false,
      });
    }

    const api = await (await GET(new Request("http://localhost/api/consult/entries"))).json();
    const client = await mcpClient();
    const mcp = await client.callTool({ name: "list_entries", arguments: {} });
    expect(mcp.isError).not.toBe(true);
    expect(JSON.parse(toolJson(mcp))).toEqual(api);
  });

  test("answers validation errors like the API (S7)", async () => {
    const client = await mcpClient();
    const mcp = await client.callTool({ name: "list_entries", arguments: { tag: "not valid" } });
    expect(mcp.isError).toBe(true);
    expect(JSON.parse(toolJson(mcp))).toEqual({
      error: {
        code: "validation_failed",
        message: "Invalid fields: tag",
        fields: ["tag"],
      },
    });
  });

  test("returns 100 visible actives in one call with no offset (S12)", async () => {
    for (let index = 0; index < 100; index += 1) {
      await testKnowledge.knowledge.createEntry(ada, {
        title: `Entry ${index}`,
        summary: "s",
        appliesWhen: "w",
        rule: "r",
        rationale: "ra",
        slug: `e-${index}`,
        status: "active",
        private: false,
      });
    }
    const client = await mcpClient();
    const mcp = await client.callTool({ name: "list_entries", arguments: {} });
    const body = JSON.parse(toolJson(mcp));
    expect(body.total).toBe(100);
    expect(body.items).toHaveLength(100);
  });
});
