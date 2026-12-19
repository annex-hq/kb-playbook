// The consult acceptance scenarios on the MCP consult surface.
import { type MemberPrincipal, requirePrincipal } from "@annex-hq/auth";
import { createTestKnowledge } from "@annex-hq/knowledge/testing";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as categories } from "../../app/api/consult/categories/route.ts";
import { GET as getEntry } from "../../app/api/consult/entries/[slug]/route.ts";
import { GET as listEntries } from "../../app/api/consult/entries/route.ts";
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

async function mcpClient(principal: MemberPrincipal = ada) {
  const who: MemberPrincipal = {
    ...principal,
    credential: principal.credential ?? { kind: "token", scope: "full_access" },
  };
  const mcpServer = buildServer({ surface: "consult", principal: who });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([mcpServer.connect(serverSide), client.connect(clientSide)]);
  clients.push(client);
  return client;
}

const readOnly = (member: MemberPrincipal): MemberPrincipal => ({
  ...member,
  credential: { kind: "token", scope: "read_only" },
});

const entry = (slug: string, extra: Record<string, unknown> = {}) =>
  testKnowledge.knowledge.createEntry(ada, {
    title: slug,
    summary: "summary",
    appliesWhen: "when",
    rule: "rule",
    rationale: "why",
    slug,
    status: "active",
    private: false,
    ...extra,
  });

describe("consult MCP", () => {
  test("S11: list, get and categories match the API JSON and errors", async () => {
    await entry("alpha");
    await entry("beta");

    const listApi = await (
      await listEntries(new Request("http://localhost/api/consult/entries"))
    ).json();
    const getApi = await (
      await getEntry(new Request("http://localhost/api/consult/entries/alpha"), {
        params: Promise.resolve({ slug: "alpha" }),
      })
    ).json();
    const categoriesApi = await (
      await categories(new Request("http://localhost/api/consult/categories"))
    ).json();

    const client = await mcpClient();
    const listMcp = await client.callTool({ name: "list_entries", arguments: {} });
    expect(listMcp.isError).not.toBe(true);
    expect(JSON.parse(toolJson(listMcp))).toEqual(listApi);

    const getMcp = await client.callTool({ name: "get_entry", arguments: { slug: "alpha" } });
    expect(getMcp.isError).not.toBe(true);
    expect(JSON.parse(toolJson(getMcp))).toEqual(getApi);

    const categoriesMcp = await client.callTool({ name: "list_categories", arguments: {} });
    expect(categoriesMcp.isError).not.toBe(true);
    expect(JSON.parse(toolJson(categoriesMcp))).toEqual(categoriesApi);

    const validationMcp = await client.callTool({
      name: "list_entries",
      arguments: { tag: "not valid" },
    });
    expect(validationMcp.isError).toBe(true);
    expect(JSON.parse(toolJson(validationMcp))).toEqual({
      error: {
        code: "validation_failed",
        message: "Invalid fields: tag",
        fields: ["tag"],
      },
    });

    await testKnowledge.knowledge.createEntry(ada, {
      title: "secret",
      summary: "s",
      appliesWhen: "w",
      rule: "r",
      rationale: "ra",
      slug: "secret",
      status: "active",
    });
    const admin = await testKnowledge.newMember("Root", "admin");
    const impersonating = { ...ada, impersonatorId: admin.member.userId };
    mocked.mockResolvedValue(impersonating);
    const impersonatingApi = await (
      await listEntries(new Request("http://localhost/api/consult/entries"))
    ).json();
    const impersonatingClient = await mcpClient(impersonating);
    const impersonatingMcp = await impersonatingClient.callTool({
      name: "list_entries",
      arguments: {},
    });
    expect(JSON.parse(toolJson(impersonatingMcp))).toEqual(impersonatingApi);
  });

  test("S12: list_entries returns all 100 visible actives with no offset", async () => {
    for (let index = 0; index < 100; index += 1) {
      await entry(`e-${index}`);
    }
    const client = await mcpClient();
    const mcp = await client.callTool({ name: "list_entries", arguments: {} });
    const body = JSON.parse(toolJson(mcp));
    expect(body.total).toBe(100);
    expect(body.items).toHaveLength(100);
  });

  test("S13: list_categories returns the same empty list as the API", async () => {
    const api = await (
      await categories(new Request("http://localhost/api/consult/categories"))
    ).json();
    const client = await mcpClient();
    const mcp = await client.callTool({ name: "list_categories", arguments: {} });
    expect(JSON.parse(toolJson(mcp))).toEqual(api);
    expect(api).toEqual({ items: [] });
  });

  test("S14: consult lists whoami, list_entries, get_entry and list_categories only", async () => {
    const client = await mcpClient(readOnly(ada));
    const names = (await client.listTools()).tools.map((tool) => tool.name).sort();
    expect(names).toEqual(["get_entry", "list_categories", "list_entries", "whoami"]);

    const whoami = await client.callTool({ name: "whoami", arguments: {} });
    expect(whoami.content).toEqual([
      {
        type: "text",
        text: JSON.stringify({ displayName: ada.member.displayName, scope: "read_only" }),
      },
    ]);
  });
});
