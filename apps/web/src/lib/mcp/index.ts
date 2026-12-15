import { registerTool } from "./registry.ts";
import { whoami } from "./whoami.ts";

registerTool(whoami);

export type { McpSurface, ToolDefinition } from "./registry.ts";
export { buildServer, isMcpSurface, registerTool } from "./registry.ts";
