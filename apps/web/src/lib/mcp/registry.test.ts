import {
  AuthenticationError,
  anonymous,
  type MemberPrincipal,
  ValidationError,
} from "@annex-hq/auth";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, test } from "vitest";
import { z } from "zod";
import { buildServer, type McpSurface, registerTool } from "./index.ts";

function principal(credential: MemberPrincipal["credential"]): MemberPrincipal {
  return {
    kind: "member",
    member: { userId: "u1", displayName: "Ada Lovelace", profile: "member" },
    credential,
  };
}
const full = principal({ kind: "token", scope: "full_access" });
const readOnly = principal({ kind: "token", scope: "read_only" });
const session = principal({ kind: "session", sessionHash: "unused" });

const clients: Client[] = [];
async function connect(surface: McpSurface, who: MemberPrincipal) {
  const server = buildServer({ surface, principal: who });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  clients.push(client);
  return client;
}
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

async function names(surface: McpSurface, who: MemberPrincipal) {
  const client = await connect(surface, who);
  return (await client.listTools()).tools.map((tool) => tool.name).sort();
}

describe("consult read tools", () => {
  test("lists whoami, list_entries, get_entry and list_categories only (S14)", async () => {
    const readTools = ["get_entry", "list_categories", "list_entries", "whoami"];
    expect(await names("consult", readOnly)).toEqual(readTools);
    expect(await names("manage", readOnly)).toEqual(readTools);
  });
});

describe("whoami", () => {
  test.each(["consult", "manage"] as const)(
    "answers on %s with name and scope only",
    async (surface) => {
      const client = await connect(surface, readOnly);
      expect(await names(surface, readOnly)).toContain("whoami");
      const result = await client.callTool({ name: "whoami", arguments: {} });
      expect(result.content).toEqual([
        { type: "text", text: JSON.stringify({ displayName: "Ada Lovelace", scope: "read_only" }) },
      ]);
    },
  );
});

describe("write tools", () => {
  const unregister: Array<() => void> = [];
  afterEach(() => {
    for (const remove of unregister.splice(0)) remove();
  });
  function registerFakes() {
    const calls: unknown[] = [];
    unregister.push(
      registerTool({
        surface: "manage",
        name: "fake_write",
        scope: "write",
        schema: { text: z.string() },
        handler: (_principal, input) => {
          calls.push(input);
          return { saved: input.text };
        },
      }),
      registerTool({
        surface: ["consult", "manage"],
        name: "fake_write_everywhere",
        scope: "write",
        schema: {},
        handler: () => "ok",
      }),
      registerTool({
        surface: "consult",
        name: "fake_read",
        scope: "read",
        schema: {},
        handler: () => "ok",
      }),
    );
    return calls;
  }

  test("manage lists them for a full_access token", async () => {
    registerFakes();
    expect(await names("manage", full)).toEqual([
      "fake_write",
      "fake_write_everywhere",
      "get_entry",
      "list_categories",
      "list_entries",
      "whoami",
    ]);
  });

  test("manage hides them from a read_only token", async () => {
    registerFakes();
    expect(await names("manage", readOnly)).toEqual([
      "get_entry",
      "list_categories",
      "list_entries",
      "whoami",
    ]);
  });

  test("manage hides them from a session credential", async () => {
    registerFakes();
    expect(await names("manage", session)).toEqual([
      "get_entry",
      "list_categories",
      "list_entries",
      "whoami",
    ]);
  });

  test("consult never lists a write tool, whatever the token", async () => {
    registerFakes();
    expect(await names("consult", full)).toEqual([
      "fake_read",
      "get_entry",
      "list_categories",
      "list_entries",
      "whoami",
    ]);
    expect(await names("consult", readOnly)).toEqual([
      "fake_read",
      "get_entry",
      "list_categories",
      "list_entries",
      "whoami",
    ]);
  });

  test("a write tool runs with the validated input of a full_access token", async () => {
    const calls = registerFakes();
    const client = await connect("manage", full);
    await client.callTool({ name: "fake_write", arguments: { text: "hi" } });
    expect(calls).toEqual([{ text: "hi" }]);
  });

  test("a tool hidden from a surface cannot be called there", async () => {
    registerFakes();
    const client = await connect("manage", readOnly);
    const result = await client.callTool({ name: "fake_write", arguments: { text: "hi" } });
    expect(result.isError).toBe(true);
  });
});

describe("registerTool", () => {
  test("refuses a second tool of the same name on a shared surface", () => {
    expect(() =>
      registerTool({
        surface: "consult",
        name: "whoami",
        scope: "read",
        schema: {},
        handler: () => 1,
      }),
    ).toThrow(/already registered/);
  });
});

describe("typed errors", () => {
  test("map a ValidationError to isError with the API error JSON", async () => {
    const unregister = registerTool({
      surface: "consult",
      name: "explode",
      scope: "read",
      schema: {},
      handler: () => {
        throw new ValidationError("Invalid fields: limit", ["limit"]);
      },
    });
    const client = await connect("consult", readOnly);
    const result = await client.callTool({ name: "explode", arguments: {} });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      {
        type: "text",
        text: JSON.stringify({
          error: { code: "validation_failed", message: "Invalid fields: limit", fields: ["limit"] },
        }),
      },
    ]);
    unregister();
  });
});

describe("buildServer", () => {
  test("refuses the anonymous principal", () => {
    expect(() => buildServer({ surface: "consult", principal: anonymous })).toThrow(
      AuthenticationError,
    );
  });
});
