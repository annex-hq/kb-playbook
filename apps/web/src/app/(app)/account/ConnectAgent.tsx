import { useId } from "react";
import { messages } from "../../../messages/en";

const PATHS = ["/api/consult", "/api/manage", "/mcp/consult", "/mcp/manage"] as const;

/** The addresses an agent connects to, from `APP_URL`, and how to authenticate (docs/mcp.md). */
export function ConnectAgent({ appUrl }: { appUrl: string }) {
  const id = useId();
  const url = (path: (typeof PATHS)[number]) => new URL(path, appUrl).toString();
  const server = (path: (typeof PATHS)[number]) => ({
    type: "http",
    url: url(path),
    headers: { Authorization: "Bearer <token>" },
  });
  const config = {
    mcpServers: {
      "knowledge-consult": server("/mcp/consult"),
      "knowledge-manage": server("/mcp/manage"),
    },
  };
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <h3 id={`${id}-heading`} className="font-semibold">
        {messages.connectAgentTitle}
      </h3>
      <p>{messages.connectAgentBearer}</p>
      <ul aria-label={messages.connectAgentUrlsLabel} className="font-mono text-sm">
        {PATHS.map((path) => (
          <li key={path} className="break-all">
            {url(path)}
          </li>
        ))}
      </ul>
      <figure className="flex flex-col gap-1">
        <figcaption className="text-text-muted">{messages.connectAgentConfigLabel}</figcaption>
        <pre className="whitespace-pre-wrap break-all font-mono text-sm">
          {JSON.stringify(config, null, 2)}
        </pre>
      </figure>
    </section>
  );
}
