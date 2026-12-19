import { listEntries } from "./list-entries.ts";
import { registerTool } from "./registry.ts";
import { whoami } from "./whoami.ts";

registerTool(whoami);
registerTool(listEntries);

export type { McpSurface, ToolDefinition } from "./registry.ts";
export { buildServer, isMcpSurface, registerTool } from "./registry.ts";
