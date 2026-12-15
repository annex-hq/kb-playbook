import type { ToolDefinition } from "./registry.ts";

/** Proves the stack end to end: the member's display name and the token scope, never the login. */
export const whoami: ToolDefinition<Record<string, never>> = {
  surface: ["consult", "manage"],
  name: "whoami",
  description: "The display name of the member and the scope of the token in use.",
  scope: "read",
  schema: {},
  handler: (principal) => ({
    displayName: principal.member.displayName,
    scope: principal.credential.kind === "token" ? principal.credential.scope : null,
  }),
};
