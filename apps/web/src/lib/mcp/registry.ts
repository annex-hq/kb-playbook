import { AuthenticationError, type MemberPrincipal, type Principal } from "@annex-hq/auth";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { z } from "zod";
import { toErrorResponse } from "../api/with-api.ts";

export type McpSurface = "consult" | "manage";

export const MCP_SURFACES: readonly McpSurface[] = ["consult", "manage"];

export function isMcpSurface(value: string): value is McpSurface {
  return (MCP_SURFACES as readonly string[]).includes(value);
}

/** A tool a feature declares. `schema` is the shape of its input (zod fields). */
export type ToolDefinition<Shape extends z.ZodRawShape = z.ZodRawShape> = {
  /** The surface or surfaces the tool is served on. */
  surface: McpSurface | readonly McpSurface[];
  name: string;
  description?: string;
  /** `write` tools are served only on `manage`, and only to a `full_access` token. */
  scope: "read" | "write";
  schema: Shape;
  /** Receives the principal of the request; its result is serialised as JSON text. */
  handler: (
    principal: MemberPrincipal,
    input: z.infer<z.ZodObject<Shape>>,
  ) => Promise<unknown> | unknown;
};

const tools: ToolDefinition[] = [];

/** Adds a tool to the registry. Returns a function that removes it again (used by tests). */
export function registerTool<Shape extends z.ZodRawShape>(
  definition: ToolDefinition<Shape>,
): () => void {
  if (tools.some((tool) => tool.name === definition.name && sharesSurface(tool, definition))) {
    throw new Error(`MCP tool "${definition.name}" is already registered`);
  }
  const entry = definition as unknown as ToolDefinition;
  tools.push(entry);
  return () => {
    const index = tools.indexOf(entry);
    if (index >= 0) tools.splice(index, 1);
  };
}

function surfacesOf(tool: ToolDefinition): readonly McpSurface[] {
  return typeof tool.surface === "string" ? [tool.surface] : tool.surface;
}

function sharesSurface(a: ToolDefinition, b: { surface: ToolDefinition["surface"] }) {
  const wanted = typeof b.surface === "string" ? [b.surface] : b.surface;
  return surfacesOf(a).some((surface) => wanted.includes(surface));
}

function isListed(tool: ToolDefinition, surface: McpSurface, principal: MemberPrincipal) {
  if (!surfacesOf(tool).includes(surface)) return false;
  if (tool.scope === "read") return true;
  return (
    surface === "manage" &&
    principal.credential.kind === "token" &&
    principal.credential.scope === "full_access"
  );
}

/**
 * The MCP server of one request: only the tools of `surface` the principal may use are
 * registered. An anonymous principal throws `AuthenticationError` before any tool is registered.
 */
export function buildServer({
  surface,
  principal,
}: {
  surface: McpSurface;
  principal: Principal;
}): McpServer {
  if (principal.kind === "anonymous") throw new AuthenticationError();
  const server = new McpServer({ name: "knowledge-base", version: "0.0.0" });
  for (const tool of tools) {
    if (!isListed(tool, surface, principal)) continue;
    server.registerTool(
      tool.name,
      { ...(tool.description ? { description: tool.description } : {}), inputSchema: tool.schema },
      async (input: z.infer<z.ZodObject<z.ZodRawShape>>) => {
        try {
          const result = await tool.handler(principal, input);
          return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
        } catch (error) {
          const response = toErrorResponse(error);
          return {
            isError: true,
            content: [{ type: "text" as const, text: JSON.stringify(await response.json()) }],
          };
        }
      },
    );
  }
  return server;
}
